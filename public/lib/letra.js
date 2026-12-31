// Identificação da música e acompanhamento da posição pela letra cantada.
// O reconhecedor erra palavras o tempo todo com banda tocando; por isso nada aqui
// exige frase exata: alinhamos as últimas palavras ouvidas com a letra inteira.
export const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9\s-]/g, ' ').replace(/-/g, ' ').trim();
export const palavras = (s) => normalizar(s).split(/\s+/).filter(Boolean);

/** Saída do reconhecedor → palavras; '?' marca algo dito que não está no repertório. */
export const DESCONHECIDA = '?';
export const lerVoz = (t) => (t || '').split(/\s+/).flatMap((p) => (p === '[unk]' ? [DESCONHECIDA] : palavras(p)));

const FRACAS = new Set('a o as os e de do da dos das em no na nos nas um uma que me te se eu tu ele ela meu teu seu minha tua sua por pra para com ao aos lhe nos vos oh ah mas ou ja so foi'.split(' '));

function distancia(a, b) {
  let ant = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] !== b[j - 1]));
    ant = cur;
  }
  return ant[b.length];
}
const memo = new Map();
export function semelhanca(a, b) {
  if (a === b) return 1;
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 2) return 0;
  const k = a < b ? a + ' ' + b : b + ' ' + a;
  let v = memo.get(k);
  if (v === undefined) {
    const r = 1 - distancia(a, b) / Math.max(a.length, b.length);
    v = r >= 0.7 ? r * 0.8 : 0;
    if (memo.size > 50000) memo.clear();
    memo.set(k, v);
  }
  return v;
}

/** Alinhamento local (Smith-Waterman). Devolve a pontuação em cada posição final da letra. */
function alinhar(ouvidas, letra, peso) {
  const m = letra.length;
  let ant = new Float64Array(m + 1), antC = new Uint16Array(m + 1), antF = new Uint16Array(m + 1);
  const fim = new Float64Array(m), certas = new Uint16Array(m), fortes = new Uint16Array(m); // fortes: casadas que têm significado próprio
  ouvidas.forEach((o, i) => {
    const cur = new Float64Array(m + 1), curC = new Uint16Array(m + 1), curF = new Uint16Array(m + 1);
    for (let j = 1; j <= m; j++) {
      const s = semelhanca(o, letra[j - 1]);
      let v = 0, c = 0, f = 0;
      const d = ant[j - 1] + (s ? s * peso(letra[j - 1]) : -0.5);
      if (d > v) { v = d; c = antC[j - 1] + (s ? 1 : 0); f = antF[j - 1] + (s && !fraca(o) ? 1 : 0); }
      if (ant[j] - 0.35 > v) { v = ant[j] - 0.35; c = antC[j]; f = antF[j]; }
      if (cur[j - 1] - 0.35 > v) { v = cur[j - 1] - 0.35; c = curC[j - 1]; f = curF[j - 1]; }
      cur[j] = v; curC[j] = c; curF[j] = f;
      // só conta como "posição atual" se terminar numa palavra casada recente
      const recente = 1 - 0.06 * (ouvidas.length - 1 - i);
      if (s && v * recente > fim[j - 1]) { fim[j - 1] = v * recente; certas[j - 1] = c; fortes[j - 1] = f; }
    }
    ant = cur; antC = curC; antF = curF;
  });
  return { fim, certas, fortes };
}

export const fraca = (p) => FRACAS.has(p) || p.length < 3;
const pares = (l, n) => l.slice(0, Math.max(0, l.length - n + 1)).map((_, i) => l.slice(i, i + n).join(' '));

export class Identificador {
  /** musicas: [{ id, palavras: [...] }] */
  constructor(musicas) {
    this.df = new Map();
    this.musicas = musicas.map((m) => {
      const pistas = new Set([...m.palavras.filter((p) => !fraca(p)), ...pares(m.palavras, 2), ...pares(m.palavras, 3)]);
      for (const p of pistas) this.df.set(p, (this.df.get(p) || 0) + 1);
      return { ...m, pistas };
    });
    const unica = new Map();
    for (const m of musicas) for (const p of new Set(m.palavras)) unica.set(p, (unica.get(p) || 0) + 1);
    this.peso = (p) => (fraca(p) ? 0.3 : 0.6 / Math.sqrt(unica.get(p) || 1) + 0.4);
  }
  /**
   * certeza: ouviu uma frase quase inteira da música, ou muitos pedaços que só ela tem. O reconhecedor embutido só devolve
   * palavras do repertório, então qualquer canto vira pedaços soltos dessas letras: poucos
   * deles geram só suspeita, que precisa de outra prova (a transcrição livre).
   */
  identificar(ouvidas) {
    const janela = ouvidas.slice(-34), conhecidas = janela.filter((p) => p !== DESCONHECIDA);
    // Fala (pregação, avisos) é cheia de palavras de fora do repertório; canto quase não tem.
    const estranhas = janela.length - conhecidas.length;
    const frase = conhecidas.slice(-16), solto = conhecidas.slice(-30);
    const valor = new Map();
    for (const p of solto) if (!fraca(p)) valor.set(p, 0.5);
    for (const n of [2, 3]) for (let i = 0; i + n <= solto.length; i++) {
      const g = solto.slice(i, i + n), fortes = g.filter((p) => !fraca(p)).length;
      valor.set(g.join(' '), fortes ? 0.6 : 0.35);
    }
    const lista = [];
    for (const m of this.musicas) {
      let pistas = 0;
      for (const [p, v] of valor) if (m.pistas.has(p)) pistas += v / this.df.get(p) ** 1.5;
      if (this.musicas.length > 300 && pistas < 0.3) continue;
      const { fim, certas, fortes } = alinhar(frase, m.palavras, this.peso);
      let k = 0;
      for (let j = 0; j < fim.length; j++) if (fim[j] > fim[k]) k = j;
      if (fim.length && fim[k] + pistas > 0.8) lista.push({ id: m.id, pontos: fim[k], pistas, certas: certas[k], fortes: fortes[k], posicao: k });
    }
    const maior = (campo, menos) => Math.max(0, ...lista.filter((x) => x !== menos).map((x) => x[campo]));
    lista.sort((a, b) => b.pontos + b.pistas - a.pontos - a.pistas);
    const um = lista[0];
    const certeza = !!um && ((um.pontos >= LIMIAR.frase && um.certas >= 5 && um.fortes >= 2 && um.pontos >= 1.4 * maior('pontos', um))
      || (um.pistas >= LIMIAR.muitas + LIMIAR.estranha * estranhas && um.pistas >= LIMIAR.folga * maior('pistas', um)));
    const suspeita = certeza || (!!um && (solto.length >= LIMIAR.palavras && um.pistas >= LIMIAR.pistas + LIMIAR.estranha * estranhas && um.pistas >= LIMIAR.folga * maior('pistas', um)));
    return { lista: lista.slice(0, 3), certeza, suspeita };
  }
}
export const LIMIAR = { frase: 3.2, muitas: 5, pistas: 2.2, folga: 2.5, palavras: 5, estranha: 2 };

/** Quanto uma transcrição livre combina com uma letra: { pontos, certas, fortes, posicao }. */
export function comparar(ouvidas, letra) {
  const { fim, certas, fortes } = alinhar(ouvidas.slice(-30), letra, (p) => (fraca(p) ? 0.3 : 1));
  let k = 0;
  for (let j = 0; j < fim.length; j++) if (fim[j] > fim[k]) k = j;
  return { pontos: fim[k] || 0, certas: certas[k] || 0, fortes: fortes[k] || 0, posicao: k };
}

/**
 * Acompanha a posição na letra. Entre um trecho reconhecido e outro, avança sozinho no
 * ritmo de quem canta, mas só um pouco: sem nova confirmação, para e espera.
 */
export class Seguidor {
  constructor(letra, posicao = 0, agora = 0) {
    this.letra = letra;
    this.ritmo = 1.1;            // palavras por segundo
    this.peso = (p) => (fraca(p) ? 0.4 : 1);
    this.ir(posicao, agora);
  }
  ir(posicao, agora) { this.posicao = this.ancora = posicao; this.quando = agora; }
  /** Posição prevista pelo ritmo, sem limite (usada para escolher entre refrões iguais). */
  _prevista(agora) { return Math.min(this.letra.length - 1, this.ancora + this.ritmo * (agora - this.quando)); }
  /** agora em segundos. Devolve true se a posição mudou. */
  ouvir(ouvidas, agora) {
    const { fim } = alinhar(ouvidas.filter((p) => p !== DESCONHECIDA).slice(-8), this.letra, this.peso);
    const espera = agora - this.quando, centro = this._prevista(agora);
    const de = this.ancora - 1, ate = Math.max(this.ancora + 14, centro + 8 + 0.5 * espera);
    let melhor = -1, nota = 0;
    for (let j = 0; j < fim.length; j++) {
      const perto = j >= de && j <= ate;
      const v = fim[j] - (perto ? 0.03 * Math.min(Math.abs(j - this.ancora), Math.abs(j - centro)) : 1.2 + Math.min(0.8, 0.01 * Math.abs(j - centro)));
      if (v > nota && fim[j] >= (perto ? 1.2 : espera > 12 ? 1.9 : 2.6)) { nota = v; melhor = j; }
    }
    if (melhor < 0 || melhor === this.ancora) return false;
    if (melhor < this.ancora && this.ancora - melhor <= 3) return false; // oscilação do resultado parcial
    const andou = melhor - this.ancora;
    if (andou > 3 && andou < 40 && espera > 1.5) this.ritmo = Math.max(0.5, Math.min(2.5, 0.6 * this.ritmo + 0.4 * andou / espera));
    this.ir(melhor, agora);
    return true;
  }
  /** Chamar enquanto houver som; faz a rolagem não travar em trechos mal ouvidos. */
  avancar(agora) {
    const p = Math.max(this.posicao, Math.floor(Math.min(this._prevista(agora), this.ancora + 14)));
    if (p === this.posicao) return false;
    this.posicao = p;
    return true;
  }
}

/** Frases que o reconhecedor deve esperar ouvir (mantém acentos, que o modelo usa). */
export function frasesGramatica(textos) {
  const s = new Set();
  for (const t of textos) for (const l of t) {
    const f = l.toLowerCase().replace(/[^\p{L}\s-]/gu, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
    if (f) s.add(f);
  }
  return [...s];
}
