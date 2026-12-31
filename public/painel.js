// Painel inferior da cifra: campo harmônico e acordes desenhados para o instrumento escolhido.
import { montar, banda, lerAcorde, campoHarmonico, AFINACAO, hz } from './lib/acordes.js';
import { nomeTom, nomeNota, lerTom } from './lib/cifra.js';

export const INSTRUMENTOS = { violao: 'Violão', teclado: 'Teclado', guitarra: 'Guitarra', baixo: 'Baixo' };
const ORDEM = ['baixo', 'violao', 'guitarra', 'teclado'];
const DICA = {
  baixo: 'Tônica no tempo forte, quinta de apoio. Só você fica no grave.',
  violao: 'Três cordas do meio, sem os bordões: o grave é do baixo.',
  guitarra: 'Tríade nas cordas agudas, ataques curtos ou dedilhado.',
  teclado: 'Mão direita no agudo e notas longas. Deixe a mão esquerda livre.',
};
const NS = 'http://www.w3.org/2000/svg';
function svg(w, h, rotulo) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('width', w); s.setAttribute('height', h);
  s.setAttribute('role', 'img'); s.setAttribute('aria-label', rotulo); s.classList.add('desenho');
  return (tag, atr, txt) => { if (!tag) return s; const e = document.createElementNS(NS, tag); for (const k in atr) e.setAttribute(k, atr[k]); if (txt !== undefined) e.textContent = txt; s.append(e); return e; };
}
function braco(m, inst, nome) {
  const cordas = AFINACAO[inst].length, pontos = m.pontos || m.casas.flatMap((c, i) => (c === null ? [] : [{ corda: i, casa: c }]));
  const presas = pontos.map((p) => p.casa).filter((c) => c > 0), maior = Math.max(1, ...presas);
  const ini = maior <= 4 ? 1 : Math.min(...presas), N = Math.max(4, maior - ini + 1);
  const L = 22, T = 18, dx = cordas === 4 ? 17 : 12, dy = 17, larg = dx * (cordas - 1), w = L + larg + 12, h = T + N * dy + 6;
  const d = svg(w, h, `${nome}, ${INSTRUMENTOS[inst]}: ` + AFINACAO[inst].map((_, i) => { const p = pontos.find((q) => q.corda === i); return `corda ${cordas - i} ${p ? (p.casa ? 'casa ' + p.casa : 'solta') : 'não toca'}`; }).join(', '));
  for (let i = 0; i <= N; i++) d('line', { x1: L, x2: L + larg, y1: T + i * dy, y2: T + i * dy, class: i === 0 && ini === 1 ? 'pestana-zero' : 'traste' });
  for (let i = 0; i < cordas; i++) d('line', { x1: L + i * dx, x2: L + i * dx, y1: T, y2: T + N * dy, class: 'corda' });
  if (ini > 1) d('text', { x: L - 8, y: T + dy * 0.72, class: 'casa' }, ini + 'ª');
  if (m.pestana) { const a = m.casas.findIndex((c) => c !== null); d('rect', { x: L + a * dx - 5.5, y: T + (m.pestana - ini + 0.5) * dy - 5.5, width: (cordas - 1 - a) * dx + 11, height: 11, rx: 5.5, class: 'dedo' }); }
  AFINACAO[inst].forEach((_, i) => {
    const p = pontos.filter((q) => q.corda === i);
    if (!p.length) { if (!m.pontos) d('text', { x: L + i * dx, y: T - 5, class: 'solta' }, '×'); return; }
    for (const q of p) q.casa === 0 ? d('circle', { cx: L + i * dx, cy: T - 8, r: 4, class: 'aberta' + (q.papel === 'apoio' ? ' apoio' : '') })
      : d('circle', { cx: L + i * dx, cy: T + (q.casa - ini + 0.5) * dy, r: 5.5, class: 'dedo' + (q.papel === 'apoio' ? ' apoio' : '') });
  });
  return d();
}
function teclas(m, nome) {
  const PRETA = [1, 3, 6, 8, 10], de = Math.floor(Math.min(...m.notas) / 12) * 12, ate = Math.max(de + 23, Math.floor(Math.max(...m.notas) / 12) * 12 + 11); // sempre duas oitavas: todos do mesmo tamanho
  const lw = 11, H = 62; let x = 0; const br = [], pr = [];
  for (let n = de; n <= ate; n++) if (PRETA.includes(n % 12)) pr.push([n, x - 3.5]); else { br.push([n, x]); x += lw; }
  const d = svg(x + 1, H + 14, `${nome}, teclado: ` + m.notas.map((n) => nomeNota(n % 12, { tonica: 0, modo: 'maior' }) + (Math.floor(n / 12) - 1)).join(', '));
  for (const [n, px] of br) d('rect', { x: px + 0.5, y: 0.5, width: lw, height: H, rx: 2, class: 'branca' + (m.notas.includes(n) ? ' toca' : '') });
  for (const [n, px] of pr) d('rect', { x: px + 0.5, y: 0.5, width: 7, height: H * 0.6, rx: 1.5, class: 'preta' + (m.notas.includes(n) ? ' toca' : '') });
  for (const [n, px] of br) if (n % 12 === 0) d('text', { x: Math.max(8, px + lw / 2), y: H + 11, class: 'oitava' }, 'C' + (n / 12 - 1));
  return d();
}

export function criarPainel(raiz, { ler, por, aoTrocar, aoEscolherTom }) {
  const q = (s) => raiz.querySelector(s);
  let inst = INSTRUMENTOS[ler('instrumento')] ? ler('instrumento') : 'violao', junto = ler('junto') === '1', modo = ler('modo') === 'todos' ? 'todos' : 'segue', solto = false; // solto: na tela Ouvir, sem música para acompanhar
  let aberto = ler('painel') ? ler('painel') === '1' : innerHeight >= 680;
  let tom = null, verso = [], fixo = null;
  let escolhido = null, tipo = 'maior'; // tom escolhido por quem canta, na tela Ouvir
  const faixa = (m) => m.notas && [Math.min(...m.notas), Math.max(...m.notas)];

  function desenharTons() {
    raiz.querySelectorAll('[data-tipo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tipo === tipo)));
    q('#notas-tom').replaceChildren(...Array.from({ length: 12 }, (_, tonica) => {
      const b = document.createElement('button'), t = { tonica, modo: tipo }; b.textContent = nomeTom(t);
      b.setAttribute('aria-pressed', String(!!escolhido && nomeTom(escolhido) === nomeTom(t)));
      b.onclick = () => aoEscolherTom(t);
      return b;
    }));
  }
  function desenharCampo() {
    q('#campo').replaceChildren(...(tom ? campoHarmonico(tom) : []).map(({ nome, grau }) => {
      const b = document.createElement('button'), g = document.createElement('small');
      b.append(nome); g.textContent = grau; b.append(g);
      b.classList.toggle('no-verso', verso.some((v) => mesma(v, nome)));
      const t = solto && lerTom(nome); // na tela Ouvir, tocar no acorde escolhe o tom (o diminuto não é tom)
      b.setAttribute('aria-pressed', String(t ? !!escolhido && nomeTom(escolhido) === nomeTom(t) : fixo === nome));
      b.onclick = () => (t ? aoEscolherTom(t) : escolher(nome));
      return b;
    }));
  }
  const mesma = (a, b) => { const x = lerAcorde(a), y = lerAcorde(b); return x && y && x.raiz === y.raiz && x.notas[1] === y.notas[1] && x.notas[2] === y.notas[2]; };
  function desenharAcordes() {
    q('#acordes').hidden = !aberto;
    q('#abrir').setAttribute('aria-expanded', String(aberto));
    q('#abrir').setAttribute('aria-label', aberto ? 'Esconder acordes' : 'Mostrar acordes');
    raiz.querySelectorAll('[data-inst]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.inst === inst)));
    q('#junto').setAttribute('aria-pressed', String(junto));
    if (!aberto) return;
    raiz.querySelectorAll('[data-modo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === modo)));
    const todos = !!tom && (solto || modo === 'todos'), campo = todos ? campoHarmonico(tom).map((c) => c.nome) : [];
    const nomes = todos ? campo : fixo ? [fixo] : verso, foco = fixo || verso[0] || campo[0] || nomes[0];
    q('#desenhos').classList.toggle('todos', todos);
    const cartoes = nomes.map((n) => [n, montar(n, inst, junto)]).filter(([, m]) => m).map(([n, m]) => {
      const f = document.createElement('figure'), c = document.createElement('figcaption');
      c.textContent = n; f.classList.toggle('no-verso', todos && (fixo ? n === fixo : verso.some((v) => mesma(v, n)))); f.append(c, inst === 'teclado' ? teclas(m, n) : braco(m, inst, n));
      return f;
    });
    q('#desenhos').replaceChildren(...cartoes);
    if (!cartoes.length) q('#desenhos').textContent = tom ? 'Toque em um acorde para ver como tocar.' : 'Os acordes aparecem com o primeiro palpite de tom.';
    // Mapa das faixas: mostra que cada instrumento ocupa um pedaço do espectro
    const mapa = q('#mapa'); mapa.hidden = !junto || !nomes.length;
    if (mapa.hidden) return;
    const b = banda(lerAcorde(foco)), pos = (n) => (100 * (n - 26)) / (92 - 26);
    q('#trilho').replaceChildren(...ORDEM.map((k) => {
      const [a, z] = faixa(b[k]), e = document.createElement('i');
      e.style.left = pos(a) + '%'; e.style.width = Math.max(5, pos(z) - pos(a)) + '%';
      e.classList.toggle('eu', k === inst); e.dataset.nome = INSTRUMENTOS[k];
      return e;
    }));
    const [a, z] = faixa(b[inst]);
    q('#dica').textContent = `${foco}: ${Math.round(hz(a))} a ${Math.round(hz(z))} Hz. ${DICA[inst]}`;
  }
  function tudo() { desenharTons(); desenharCampo(); desenharAcordes(); }
  function escolher(nome) { fixo = fixo === nome ? null : nome; if (fixo && !aberto) abrir(true); tudo(); }
  function abrir(v) { aberto = v; por('painel', v ? '1' : '0'); desenharAcordes(); }

  raiz.querySelectorAll('[data-inst]').forEach((b) => { b.onclick = () => { inst = b.dataset.inst; por('instrumento', inst); desenharAcordes(); }; });
  raiz.querySelectorAll('[data-modo]').forEach((b) => { b.onclick = () => { modo = b.dataset.modo; por('modo', modo); desenharAcordes(); }; });
  raiz.querySelectorAll('[data-tipo]').forEach((b) => { b.onclick = () => { tipo = b.dataset.tipo; desenharTons(); }; });
  q('#junto').onclick = () => { junto = !junto; por('junto', junto ? '1' : '0'); desenharAcordes(); };
  q('#abrir').onclick = () => abrir(!aberto);
  new ResizeObserver(() => { document.documentElement.style.setProperty('--painel', raiz.offsetHeight + 'px'); aoTrocar?.(); }).observe(raiz);
  return {
    tom(t) { tom = t; fixo = null; tudo(); },
    escolhido(t) { escolhido = t; if (t) tipo = t.modo; tudo(); },
    /** Na tela Ouvir não há verso para acompanhar: mostra o campo inteiro. */
    soltar(v) { if (solto === v) return; solto = v; verso = []; fixo = null; raiz.classList.toggle('solto', v); tudo(); },
    /** acordes (já transpostos) do verso atual */
    verso(l) { const n = [...new Set(l)]; if (n.join() === verso.join()) return; verso = n; fixo = null; tudo(); },
    escolher,
  };
}
