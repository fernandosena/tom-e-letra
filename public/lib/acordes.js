// Como cada instrumento toca um acorde: sozinho (formas usuais) e em banda (cada um na sua faixa).
import { partesAcorde, nomeNota } from './cifra.js';

// Cordas soltas em número MIDI, da mais grave para a mais aguda.
export const AFINACAO = { violao: [40, 45, 50, 55, 59, 64], guitarra: [40, 45, 50, 55, 59, 64], baixo: [28, 33, 38, 43] };
export const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const mod = (n) => ((n % 12) + 12) % 12;

const TIPOS = { M: [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], '7M': [0, 4, 7, 11], m7M: [0, 3, 7, 11], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], sus4: [0, 5, 7], sus2: [0, 2, 7], '7sus4': [0, 5, 7, 10], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 9: [0, 4, 7, 10, 14], add9: [0, 4, 7, 14], aug: [0, 4, 8] };

/** Lê a cifra e devolve { raiz, baixo, tipo, notas }. Extensões raras caem no tipo mais próximo. */
export function lerAcorde(nome) {
  const p = partesAcorde(nome);
  if (!p) return null;
  const q = p.sufixo, menor = /^(m(?!aj)|min|-)/.test(q);
  let tipo;
  if (/dim|°|º/.test(q)) tipo = /7/.test(q) ? 'dim7' : 'dim';
  else if (/ø/.test(q) || (menor && /7/.test(q) && /b5|5-/.test(q))) tipo = 'm7b5';
  else if (/aug|^\+|#5|5\+/.test(q)) tipo = 'aug';
  else if (/7M|maj7|M7|7\+/.test(q)) tipo = menor ? 'm7M' : '7M';
  else if (/sus/.test(q) || (/^4$|\/4|\(4/.test(q) && !menor)) tipo = /sus2/.test(q) ? 'sus2' : /7/.test(q) ? '7sus4' : 'sus4';
  else if (/7/.test(q)) tipo = menor ? 'm7' : /9/.test(q) ? '9' : '7';
  else if (/9/.test(q)) tipo = menor ? 'm' : /add|\(/.test(q) ? 'add9' : '9';
  else if (/6/.test(q)) tipo = menor ? 'm6' : '6';
  else tipo = menor ? 'm' : 'M';
  return { raiz: p.raiz, baixo: p.baixo ?? p.raiz, tipo, notas: TIPOS[tipo].map((i) => mod(p.raiz + i)) };
}

const X = null, T = (s) => [...s].map((c) => (c === 'x' ? X : +c));
const ABERTAS = {
  '0M': 'x32010', '07': 'x32310', '07M': 'x32000', '2M': 'xx0232', '2m': 'xx0231', '27': 'xx0212', '2m7': 'xx0211', '27M': 'xx0222', '2sus4': 'xx0233', '2sus2': 'xx0230',
  '4M': '022100', '4m': '022000', '47': '020100', '4m7': '022030', '4sus4': '022200', '7M': '320003', '77': '320001', '77M': '320002',
  '9M': 'x02220', '9m': 'x02210', '97': 'x02020', '9m7': 'x02010', '97M': 'x02120', '9sus4': 'x02230', '9sus2': 'x02200', '117': 'x21202',
};
// Formas móveis: casas a partir da tônica na 6ª corda (MI) ou na 5ª (LA).
const MI = { M: [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], 7: [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], '7M': [0, 2, 1, 1, 0, 0], sus4: [0, 2, 2, 2, 0, 0], '7sus4': [0, 2, 0, 2, 0, 0] };
const LA = {
  M: [X, 0, 2, 2, 2, 0], m: [X, 0, 2, 2, 1, 0], 7: [X, 0, 2, 0, 2, 0], m7: [X, 0, 2, 0, 1, 0], '7M': [X, 0, 2, 1, 2, 0], m7M: [X, 0, 2, 1, 1, 0], sus4: [X, 0, 2, 2, 3, 0], sus2: [X, 0, 2, 2, 0, 0], '7sus4': [X, 0, 2, 0, 3, 0],
  m7b5: [X, 0, 1, 0, 1, X], dim: [X, 0, 1, 2, 1, X], dim7: [X, 0, 1, 2, 1, 2], 6: [X, 0, 2, 2, 2, 2], m6: [X, 0, 2, 2, 1, 2], add9: [X, 0, 2, 4, 2, 0], 9: [X, 0, -1, 0, 0, 0], aug: [X, 0, 3, 2, 2, X],
};
const soar = (casas, cordas) => casas.flatMap((c, i) => (c === X ? [] : [cordas[i] + c]));

function movel(a) {
  const op = [];
  for (const [f, corda] of [[MI, 40], [LA, 45]]) {
    if (!f[a.tipo]) continue;
    let casa = mod(a.raiz - corda);
    if (Math.min(...f[a.tipo].filter((c) => c !== X)) + casa < 0) casa += 12;
    op.push({ casas: f[a.tipo].map((c) => (c === X ? X : c + casa)), pestana: casa > 0 && f[a.tipo].at(-1) === 0 ? casa : 0, casa });
  }
  return op.sort((x, y) => x.casa - y.casa)[0];
}
function sozinho(a, inst) {
  if (inst === 'teclado') {
    const mao = fechado(a.notas, 60), grave = 48 + a.baixo;
    return { notas: [grave, ...mao] };
  }
  if (inst === 'baixo') return linhaBaixo(a);
  const aberta = inst === 'violao' && ABERTAS[a.raiz + a.tipo];
  const f = aberta ? { casas: T(aberta), pestana: 0 } : movel(a);
  return { casas: f.casas, pestana: f.pestana, notas: soar(f.casas, AFINACAO[inst]) };
}
function linhaBaixo(a) {
  const grave = 28 + mod(a.baixo - 28), quinta = a.notas.find((n) => [6, 7, 8].includes(mod(n - a.raiz)));
  const apoio = a.baixo === a.raiz ? [28 + mod(quinta - 28), 40 + mod(quinta - 40)].find((n) => n > grave && n <= 43) ?? 28 + mod(quinta - 28) : null;
  const naCorda = (n) => { const i = [3, 2, 1, 0].find((k) => n - AFINACAO.baixo[k] >= 0); return { corda: i, casa: n - AFINACAO.baixo[i] }; };
  return { notas: apoio === null ? [grave] : [grave, apoio], pontos: [{ ...naCorda(grave), papel: 'principal' }, ...(apoio === null ? [] : [{ ...naCorda(apoio), papel: 'apoio' }])] };
}
/** Notas do acorde empilhadas sem saltos, a partir da primeira que existir em `min` ou acima. */
function fechado(pcs, min) {
  let n = min; const out = [];
  while (!pcs.includes(mod(n))) n++;
  for (; out.length < pcs.length; n++) if (pcs.includes(mod(n))) out.push(n);
  return out;
}
/** Tríade em cordas vizinhas que a mão alcança. */
function digitar(notas, cordas) {
  let melhor = null;
  for (let i = 0; i + notas.length <= cordas.length; i++) {
    const c = notas.map((n, k) => n - cordas[i + k]), presas = c.filter((v) => v > 0);
    if (c.some((v) => v < 0 || v > 15) || (presas.length && Math.max(...presas) - Math.min(...presas) > 3)) continue;
    const casas = cordas.map((_, k) => (k >= i && k < i + notas.length ? c[k - i] : X));
    const custo = Math.max(...c);
    if (!melhor || custo < melhor.custo) melhor = { casas, custo };
  }
  return melhor;
}
function subir(pcs, min, cordas) {
  for (let m = min; m < min + 14; m++) {
    const notas = fechado(pcs, m), d = digitar(notas, cordas);
    if (d) return { notas, casas: d.casas, pestana: 0 };
  }
  return null;
}
/**
 * Banda completa: baixo, violão, guitarra e teclado empilhados do grave ao agudo. A nota mais
 * grave de cada um fica sempre acima da mais aguda do anterior, então as fundamentais não se cruzam.
 */
export function banda(a) {
  const triade = a.notas.slice(0, 3), cor = a.notas.length > 3 ? a.notas.slice(1, 4) : triade;
  const baixo = linhaBaixo(a);
  const violao = subir(triade, 45, AFINACAO.violao);
  const guitarra = subir(cor, violao.notas.at(-1) + 1, AFINACAO.guitarra);
  const teclado = { notas: fechado(a.notas.length > 3 ? a.notas.slice(1) : triade, guitarra.notas.at(-1) + 1) };
  return { baixo, violao, guitarra, teclado };
}
export function montar(nome, instrumento, junto) {
  const a = lerAcorde(nome);
  return a && (junto ? banda(a)[instrumento] : sozinho(a, instrumento));
}

const GRAUS = {
  maior: [[0, '', 'I'], [2, 'm', 'IIm'], [4, 'm', 'IIIm'], [5, '', 'IV'], [7, '', 'V'], [9, 'm', 'VIm'], [11, '°', 'VII°']],
  menor: [[0, 'm', 'Im'], [2, '°', 'II°'], [3, '', 'III'], [5, 'm', 'IVm'], [7, '7', 'V7'], [8, '', 'VI'], [10, '', 'VII']],
};
export const campoHarmonico = (tom) => GRAUS[tom.modo].map(([i, s, grau]) => ({ nome: nomeNota(mod(tom.tonica + i), tom) + s, grau }));
