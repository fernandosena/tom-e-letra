// Detecção de tom. Funciona com voz sozinha ou com banda: em vez de depender de
// uma única nota, acumula quais notas soam ao longo do tempo e compara com o
// perfil de cada um dos 24 tons.
export const TAXA = 16000;
const N = 4096, SALTO = 1024, BINS = 120; // BINS: uma oitava em passos de 10 cents

const PESO_VOZ = 0.8;
// Perfis de Albrecht e Shanahan (2013)
const MAIOR = [.238, .006, .111, .006, .137, .094, .016, .214, .009, .080, .008, .081];
const MENOR = [.220, .006, .104, .123, .019, .103, .012, .214, .062, .022, .061, .052];

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const meio = len >> 1, passo = n / len;
    for (let k = 0; k < meio; k++) {
      const c = COS[k * passo], s = SEN[k * passo];
      for (let i = k; i < n; i += len) {
        const j = i + meio;
        const tr = re[j] * c + im[j] * s, ti = im[j] * c - re[j] * s;
        re[j] = re[i] - tr; im[j] = im[i] - ti;
        re[i] += tr; im[i] += ti;
      }
    }
  }
}
const COS = Float64Array.from({ length: N / 2 }, (_, k) => Math.cos(2 * Math.PI * k / N));
const SEN = Float64Array.from({ length: N / 2 }, (_, k) => Math.sin(2 * Math.PI * k / N));
const JANELA = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));

export function correlacao(a, b) {
  let ma = 0, mb = 0;
  for (let i = 0; i < 12; i++) { ma += a[i] / 12; mb += b[i] / 12; }
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < 12; i++) {
    const x = a[i] - ma, y = b[i] - mb;
    ab += x * y; aa += x * x; bb += y * y;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/** Reamostra qualquer taxa do microfone para 16 kHz, com filtro anti-aliasing. */
export class Reamostrador {
  constructor(de, para = TAXA) {
    this.razao = de / para;
    this.meia = Math.ceil(8 * Math.max(1, this.razao));
    this.corte = Math.min(1, 1 / this.razao) * 0.92;
    this.buf = new Float32Array(0);
    this.pos = this.meia;
  }
  processar(entrada) {
    if (this.razao === 1) return entrada;
    const b = new Float32Array(this.buf.length + entrada.length);
    b.set(this.buf); b.set(entrada, this.buf.length);
    const saida = [];
    let p = this.pos;
    for (; p + this.meia < b.length; p += this.razao) {
      const c = Math.floor(p);
      let s = 0;
      for (let i = c - this.meia + 1; i <= c + this.meia; i++) {
        const x = i - p, t = x * this.corte * Math.PI;
        const sinc = Math.abs(t) < 1e-9 ? 1 : Math.sin(t) / t;
        s += b[i] * sinc * this.corte * (0.5 + 0.5 * Math.cos(Math.PI * x / (this.meia + 1)));
      }
      saida.push(s);
    }
    const guarda = Math.max(0, Math.floor(p) - this.meia);
    this.buf = b.slice(guarda);
    this.pos = p - guarda;
    return Float32Array.from(saida);
  }
}

export class DetectorTom {
  constructor({ meiaVida = 20 } = {}) {
    this.decaimento = Math.pow(0.5, SALTO / TAXA / meiaVida);
    this.reiniciar();
  }
  reiniciar() {
    this.fila = new Float32Array(N);
    this.novos = 0;
    this.hist = new Float64Array(BINS);
    this.bloco = new Float64Array(BINS); // notas ouvidas desde a última consulta do rastreador
    this.som = new Float64Array(BINS);   // o mesmo, sem destacar a voz: serve para deduzir os acordes
    this.espectros = [];
    this.segundos = 0;   // tempo (com decaimento) de material musical ouvido
    this.nivel = 0;
    this.volume = this.pico = this.auge = 0; // volume suavizado, pico recente e pico da sessão
    this.sustentos = []; // quanto do som fica parado na mesma frequência (banda: alto)
    this.canto = false;
    this.notas = [];     // altura cantada nos últimos 6 s (null = sem nota clara)
  }
  /** Recebe áudio mono a 16 kHz. */
  processar(x) {
    for (let i = 0; i < x.length;) {
      const q = Math.min(SALTO - this.novos, x.length - i);
      this.fila.copyWithin(0, q);
      this.fila.set(x.subarray(i, i + q), N - q);
      this.novos += q; i += q;
      if (this.novos === SALTO) { this.novos = 0; this._quadro(); }
    }
  }
  _quadro() {
    let e = 0;
    for (let i = N - SALTO; i < N; i++) e += this.fila[i] ** 2;
    this.nivel = Math.sqrt(e / SALTO);
    // Respiração, pausa e zumbido da sala não são canto: só conta o que chega perto do volume de quem canta.
    this.volume += 0.12 * (this.nivel - this.volume);
    this.pico = Math.max(this.pico * 0.9985, this.volume); this.auge = Math.max(this.auge, this.volume);
    const mudo = this.nivel < Math.max(0.0015, 0.15 * this.pico, 0.06 * this.auge);
    const nota = mudo ? null : notaAtual(this.fila);
    this.notas.push(nota);
    if (this.notas.length > 94) this.notas.shift();
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = this.fila[i] * JANELA[i];
    fft(re, im);
    const kMax = Math.ceil(2100 * N / TAXA);
    const mag = new Float64Array(kMax + 2);
    for (let k = 0; k < mag.length; k++) mag[k] = Math.hypot(re[k], im[k]);
    this.espectros.push(mag);
    if (this.espectros.length > 5) this.espectros.shift();
    if (mudo || this.espectros.length < 5) return;

    // Mediana no tempo: palmas e bateria (curtas) somem, notas (sustentadas) ficam.
    const h = new Float64Array(mag.length), t = new Array(5);
    let parado = 0, tudo = 0;
    for (let k = 0; k < h.length; k++) {
      for (let j = 0; j < 5; j++) t[j] = this.espectros[j][k];
      t.sort((a, b) => a - b);
      h[k] = t[2];
      if (k >= 26 && k < 530) { parado += t[2] ** 2; tudo += (t[0] ** 2 + t[1] ** 2 + t[2] ** 2 + t[3] ** 2 + t[4] ** 2) / 5; }
    }
    this.sustentos.push(parado / (tudo || 1));
    if (this.sustentos.length > 94) this.sustentos.shift();
    const acum = new Float64Array(h.length + 1);
    let topo = 0;
    for (let k = 0; k < h.length; k++) { acum[k + 1] = acum[k] + h[k]; topo = Math.max(topo, h[k]); }

    const quadro = new Float64Array(BINS);
    let total = 0;
    for (let k = Math.ceil(100 * N / TAXA); k < kMax; k++) {
      if (h[k] <= h[k - 1] || h[k] < h[k + 1] || h[k] < topo * 0.03) continue;
      // Só picos bem acima da vizinhança: ruído de ventilador e murmúrio não passam.
      const a = Math.max(0, k - 14), b = Math.min(h.length, k + 15);
      if (h[k] < 2.5 * (acum[b] - acum[a]) / (b - a)) continue;
      const l0 = Math.log(h[k - 1] + 1e-12), l1 = Math.log(h[k] + 1e-12), l2 = Math.log(h[k + 1] + 1e-12);
      const f = (k + 0.5 * (l0 - l2) / (l0 - 2 * l1 + l2 || 1)) * TAXA / N;
      const peso = Math.sqrt(h[k]);
      // Um pico pode ser harmônico de uma nota mais grave (f/2, f/3...).
      for (let n = 1, g = 1; n <= 5; n++, g *= 0.6) {
        const nota = 12 * Math.log2(f / n / 440) + 69;
        if (nota < 40) break;
        quadro[((Math.round(nota * 10) % BINS) + BINS) % BINS] += peso * g;
        total += peso * g;
      }
    }
    if (!total) return;
    for (let i = 0; i < BINS; i++) this.som[i] += quadro[i] / total;
    // Voz sozinha (som periódico): a própria nota cantada vale mais que os harmônicos dela.
    const mistura = nota === null ? 0 : PESO_VOZ;
    if (mistura) {
      for (let i = 0; i < BINS; i++) quadro[i] *= 1 - mistura;
      quadro[((Math.round(nota * 10) % BINS) + BINS) % BINS] += mistura * total;
    }
    for (let i = 0; i < BINS; i++) {
      this.hist[i] = this.hist[i] * this.decaimento + quadro[i] / total;
      this.bloco[i] += quadro[i] / total;
    }
    this.segundos = this.segundos * this.decaimento + SALTO / TAXA;
  }
  /**
   * Há canto ou música? Falso para voz que desliza sem parar nas notas: pregação, avisos.
   * Medido: fala mantém a nota em até 24% dos trechos; canto, em pelo menos 38%.
   */
  cantando() {
    let trechos = 0, firmes = 0;
    for (let i = 3; i < this.notas.length; i++) {
      const t = this.notas.slice(i - 3, i + 1);
      if (t.includes(null)) continue;
      trechos++;
      if (Math.max(...t) - Math.min(...t) < 0.8) firmes++;
    }
    // Numa pausa não há o que medir: vale a última conclusão.
    if (trechos >= 10) this.canto = firmes / trechos >= 0.31;
    else if (this.sustentos.length >= 47 && this.sustentos.reduce((a, b) => a + b) / this.sustentos.length > 0.57) this.canto = true;
    return this.canto;
  }
  tirarSom() { const b = this.som; this.som = new Float64Array(BINS); return b; }
  tirarBloco() { const b = this.bloco; this.bloco = new Float64Array(BINS); return b; }
  /** Desvio da afinação em relação a A=440, em semitons (-0.5 a 0.5). */
  afinacao() {
    let c = 0, s = 0;
    for (let i = 0; i < BINS; i++) {
      const a = 2 * Math.PI * (i % 10) / 10;
      c += this.hist[i] * Math.cos(a); s += this.hist[i] * Math.sin(a);
    }
    return Math.atan2(s, c) / (2 * Math.PI);
  }
  croma() {
    const desvio = this.afinacao() * 10, out = new Float64Array(12);
    for (let i = 0; i < BINS; i++) {
      const p = (i - desvio + BINS) / 10, n = Math.round(p), d = p - n;
      out[((n % 12) + 12) % 12] += this.hist[i] * Math.exp(-0.5 * (d / 0.22) ** 2);
    }
    return out;
  }
  /**
   * musica (opcional): { modo, tonica, perfil } da música já identificada. Saber o
   * modo e os acordes elimina a confusão clássica entre um tom e seu relativo.
   */
  estimar(musica = null) {
    if (this.segundos < 1.5) return null;
    const cr = this.croma().map(Math.sqrt), lista = [];
    for (let t = 0; t < 12; t++) for (const modo of ['maior', 'menor']) {
      if (musica && modo !== musica.modo) continue;
      const base = modo === 'maior' ? MAIOR : MENOR;
      let pontos = correlacao(cr, base.map((_, i) => base[(i - t + 12) % 12]));
      if (musica?.perfil) {
        const d = t - musica.tonica;
        pontos = 0.5 * pontos + 0.5 * correlacao(cr, musica.perfil.map((_, i) => musica.perfil[(i - d + 24) % 12]));
      }
      lista.push({ tonica: t, modo, pontos });
    }
    lista.sort((a, b) => b.pontos - a.pontos);
    const [um, dois] = lista;
    const tempo = Math.min(1, this.segundos / 8);
    const confianca = Math.max(0, Math.min(1, (um.pontos - dois.pontos) / 0.12)) * tempo * Math.max(0, Math.min(1, um.pontos / 0.6));
    return { ...um, confianca, segundo: dois, cents: Math.round(this.afinacao() * 100) };
  }
}

/** Nota que está soando agora (YIN). Serve só de retorno visual imediato. */
export function notaAtual(x) {
  const W = 1024, maxLag = 220;
  if (x.length < W + maxLag) return null;
  const o = x.length - W - maxLag;
  let e = 0;
  for (let i = 0; i < W; i++) e += x[o + i] ** 2;
  if (e / W < 1e-5) return null;
  let soma = 0, melhor = 0;
  const d = new Float64Array(maxLag + 1).fill(1);
  for (let lag = 1; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const v = x[o + i] - x[o + i + lag]; s += v * v; }
    soma += s;
    d[lag] = soma ? s * lag / soma : 1;
  }
  for (let lag = 16; lag < maxLag; lag++) {
    if (d[lag] < 0.15 && d[lag] <= d[lag + 1]) { melhor = lag; break; }
  }
  if (!melhor) return null;
  const a = d[melhor - 1], b = d[melhor], c = d[melhor + 1];
  const lag = melhor + 0.5 * (a - c) / (a - 2 * b + c || 1);
  return 69 + 12 * Math.log2(TAXA / lag / 440);
}

/**
 * Acompanha o tom ao longo do tempo (modelo oculto de Markov). Cada estado é uma altura
 * possível da tônica, em passos de 10 cents: quem canta sem instrumento sobe "mais ou
 * menos" um tom e escorrega aos poucos, e isso precisa caber.
 * Com a música conhecida, usa o modo e os acordes dela; sem música, considera maior e menor.
 */
export class RastreadorTom {
  constructor(musica = null) {
    this.modos = musica ? [musica.modo] : ['maior', 'menor'];
    this.logs = this.modos.map((modo) => {
      const base = modo === 'maior' ? MAIOR : MENOR, soma = musica?.perfil?.reduce((a, b) => a + b, 0) || 0;
      const p = base.map((v, i) => (soma ? 0.5 * v + 0.5 * musica.perfil[(musica.tonica + i) % 12] / soma : v));
      return Float64Array.from({ length: BINS }, (_, b) => {
        let e = AJUSTE.piso / 10;
        for (let k = 0; k < 12; k++) { const d = Math.abs(b - 10 * k), v = Math.min(d, BINS - d); e += p[k] * Math.exp(-0.5 * (v / 3) ** 2) / 7.5; }
        return Math.log(e);
      });
    });
    this.probs = this.modos.map(() => new Float64Array(BINS).fill(1 / BINS / this.modos.length));
    this.cantado = 0; // segundos de canto já ouvidos
  }
  /** Tons mais prováveis agora, do maior para o menor: [{ tonica, modo, parte }], partes somam 1. */
  palpites() {
    let m = 0, k = 0;
    this.probs.forEach((p, i) => { for (let s = 0; s < BINS; s++) if (p[s] > this.probs[m][k]) { m = i; k = s; } });
    const desvio = k - 10 * Math.round(k / 10), lista = []; // todos na afinação de quem canta
    this.probs.forEach((p, i) => { for (let t = 0; t < 12; t++) {
      let parte = 0;
      for (let d = -5; d < 5; d++) parte += p[(10 * t + desvio + d + 2 * BINS) % BINS];
      lista.push({ tonica: t, modo: this.modos[i], parte });
    } });
    // Um tom maior e seu relativo menor usam as mesmas notas: a melodia sozinha quase não os separa,
    // e as provas repetidas dão uma certeza falsa. A divisão entre os dois fica mais cautelosa.
    if (this.modos.length === 2) for (let t = 0; t < 12; t++) {
      const a = lista[t], b = lista[12 + (t + 9) % 12], soma = a.parte + b.parte;
      const razao = AJUSTE.maior * ((a.parte + 1e-9) / (b.parte + 1e-9)) ** AJUSTE.relativo;
      a.parte = soma * razao / (1 + razao); b.parte = soma - a.parte; a.par = b.par = soma;
    }
    return lista.sort((a, b) => b.parte - a.parte);
  }
  /** bloco: notas do último meio segundo. Devolve { tonica, modo, altura, cents, confianca, cantado }. */
  ouvir(bloco) {
    let massa = 0;
    for (const v of bloco) massa += v;
    if (massa > 0.5) {
      this.cantado += massa * SALTO / TAXA;
      let max = -Infinity;
      const novos = this.probs.map((prob, m) => {
        const novo = new Float64Array(BINS), log = this.logs[m];
        for (let s = 0; s < BINS; s++) {
          const viz = 0.96 * prob[s] + 0.02 * (prob[(s + 1) % BINS] + prob[(s + BINS - 1) % BINS]);
          let l = Math.log((1 - AJUSTE.salto) * viz + AJUSTE.salto / BINS / this.modos.length);
          for (let b = 0; b < BINS; b++) if (bloco[b]) l += AJUSTE.peso * bloco[b] * log[(b - s + BINS) % BINS];
          novo[s] = l; max = Math.max(max, l);
        }
        return novo;
      });
      let z = 0;
      for (const n of novos) for (let s = 0; s < BINS; s++) z += n[s] = Math.exp(n[s] - max);
      this.probs = novos.map((n) => n.map((v) => v / z));
    }
    const um = this.palpites()[0], prob = this.probs[this.modos.indexOf(um.modo)], centro = 10 * um.tonica;
    let k = centro, conf = 0;
    for (let d = -5; d <= 5; d++) if (prob[(centro + d + BINS) % BINS] > prob[(k + BINS) % BINS]) k = centro + d;
    if (um.par === undefined) for (let d = -5; d <= 5; d++) conf += prob[(k + d + 2 * BINS) % BINS];
    else conf = um.par * (um.parte / um.par >= 0.75 ? 1 : um.parte / um.par); // sem a música: precisa também se decidir entre os relativos
    const altura = (k + BINS) % BINS / 10;
    return { tonica: um.tonica, modo: um.modo, altura, cents: 10 * (k - centro), confianca: conf, cantado: this.cantado };
  }
}
export const AJUSTE = { peso: 0.35, salto: 0.001, piso: 0.1, relativo: 0.3, maior: 3 }; // maior: a maioria das músicas do repertório é em tom maior
