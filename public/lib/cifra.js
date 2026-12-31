// Leitura de cifras coladas pelo usuário e transposição.
// Aceita os dois formatos comuns: acordes na linha de cima e [C] no meio da letra.
import { correlacao } from './tom.js';

const SUST = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BEM = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETRA = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ACORDE = /^\(?([A-G])([#b]?)((?:maj|min|dim|aug|sus|add|m|M|º|°|ø|\+|-|[#b]?\d{1,2}|\((?:[#b]?\d{1,2}[+\-M]?[,/]?)+\)|\/[#b]?\d{1,2}[+\-M]?)*)(?:\/([A-G])([#b]?))?\)?$/;

const classe = (l, a) => (LETRA[l] + (a === '#' ? 1 : a === 'b' ? 11 : 0)) % 12;
export const ehAcorde = (s) => ACORDE.test(s);

/** Tons escritos com bemol; o resto usa sustenido. */
export function usaBemol({ tonica, modo }) {
  return (modo === 'menor' ? [0, 2, 3, 5, 7, 10] : [1, 3, 5, 8, 10]).includes(tonica);
}
export function nomeTom(tom) {
  return (usaBemol(tom) ? BEM : SUST)[tom.tonica] + (tom.modo === 'menor' ? 'm' : '');
}
export const nomeNota = (n, tom) => (usaBemol(tom) ? BEM : SUST)[n];
export function partesAcorde(s) {
  const m = ACORDE.exec(s);
  return m && { raiz: classe(m[1], m[2]), sufixo: m[3] || '', baixo: m[4] ? classe(m[4], m[5]) : null };
}
export function lerTom(s) {
  const m = /^\s*([A-G])([#b]?)(m?)\s*$/.exec(s || '');
  return m && { tonica: classe(m[1], m[2]), modo: m[3] ? 'menor' : 'maior' };
}
/** Tônica em que a música deve abrir para soar no tom escolhido. Sol maior e Mi menor têm o mesmo campo: vale o relativo. */
export function tonicaPara(escolhido, original) {
  if (escolhido.modo === original.modo) return escolhido.tonica;
  return (escolhido.tonica + (escolhido.modo === 'maior' ? 9 : 3)) % 12;
}
export function transpor(acorde, passos, bemol) {
  const m = ACORDE.exec(acorde);
  if (!m) return acorde;
  const n = (l, a) => (bemol ? BEM : SUST)[(classe(l, a) + passos + 120) % 12];
  const raiz = acorde.indexOf(m[1]);
  let s = acorde.slice(0, raiz) + n(m[1], m[2]) + (m[3] || '');
  if (m[4]) s += '/' + n(m[4], m[5]);
  return s + (acorde.endsWith(')') && acorde.startsWith('(') ? ')' : '');
}

const VOGAL = /[aeiouáàâãéêíóôõúü]/i;
const ENCONTRO = /^([pbtdcgfv][rl]|[cln]h)$/i;
/** Onde começa cada sílaba de uma palavra em português. */
export function silabas(p) {
  const nucleos = []; // [início, fim) de cada grupo de vogais que soa junto
  for (let i = 0; i < p.length; i++) {
    if (!VOGAL.test(p[i])) continue;
    if (/u/i.test(p[i]) && /[qg]/i.test(p[i - 1] || '') && /[aeioáâãéêíóô]/i.test(p[i + 1] || '')) continue;
    const ant = nucleos.at(-1);
    if (ant && ant[1] === i) {
      const par = p.slice(i - 1, i + 1).toLowerCase(), resto = p.slice(i + 1);
      const hiato = /^(nh|[lmnrz]($|[^aeiouáàâãéêíóôõúh]))/i.test(resto);
      const junta = /^(ão|ãe|õe|ãi)$/.test(par) || (/^[aeoáâéêóô][iu]$|^[iu][iu]$/.test(par) && !hiato && ant[1] - ant[0] === 1)
        || (/^[iu][aeo]$/.test(par) && /[áâéêíóôú]/i.test(p.slice(0, i - 1)));
      if (junta) { ant[1] = i + 1; continue; }
    }
    nucleos.push([i, i + 1]);
  }
  const inicios = [0];
  for (let k = 1; k < nucleos.length; k++) {
    const de = nucleos[k - 1][1], ate = nucleos[k][0];
    let c = p.slice(de, ate);
    const q = /[qg]u$/i.test(c) ? 2 : ENCONTRO.test(c.slice(-2)) ? 2 : Math.min(1, c.length);
    inicios.push(ate - q);
  }
  return inicios;
}
/** Sílaba [início, fim) da linha onde cai uma posição; espaço conta como a palavra seguinte. */
export function silabaEm(texto, pos) {
  let i = pos;
  while (i < texto.length && !/[\p{L}]/u.test(texto[i])) i++;
  if (i >= texto.length) return null;
  let a = i, b = i;
  while (a > 0 && /\p{L}/u.test(texto[a - 1])) a--;
  while (b < texto.length && /\p{L}/u.test(texto[b])) b++;
  const s = silabas(texto.slice(a, b)).map((x) => x + a), k = s.findLastIndex((x) => x <= i);
  return [s[k], s[k + 1] ?? b];
}

function linhaDeAcordes(l) {
  const p = l.trim().split(/\s+/).filter((t) => !/^[|\-%x\d]+$/i.test(t));
  return p.length > 0 && p.every(ehAcorde);
}

/** texto → [{ tipo: 'secao'|'letra'|'vazia', texto, acordes: [{ pos, nome }] }] */
export function lerCifra(texto) {
  const linhas = texto.replace(/\r/g, '').replace(/\t/g, '    ').split('\n'), saida = [];
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i].trimEnd();
    if (!l.trim()) { if (saida.length && saida.at(-1).tipo !== 'vazia') saida.push({ tipo: 'vazia', texto: '', acordes: [] }); continue; }
    if (/^\s*[A-Ge]\|?[-\d|hpbx/~ ]{6,}$/.test(l)) continue; // tablatura
    const sec = /^\s*\[([^\]]+)\]\s*(.*)$/.exec(l);
    if (sec && !ehAcorde(sec[1])) {
      saida.push({ tipo: 'secao', texto: sec[1], acordes: [] });
      if (!sec[2]) continue;
      linhas[i--] = sec[2];
      continue;
    }
    if (linhaDeAcordes(l)) {
      const acordes = [...l.matchAll(/\S+/g)].filter((m) => ehAcorde(m[0])).map((m) => ({ pos: m.index, nome: m[0] }));
      const prox = linhas[i + 1]?.trimEnd();
      const casa = prox?.trim() && !linhaDeAcordes(prox) && !/^\s*\[/.test(prox);
      // Na cifra colada o acorde raramente cai na coluna exata: encosta no começo da sílaba.
      if (casa) acordes.forEach((a, k) => {
        const s = silabaEm(prox, a.pos), min = k ? acordes[k - 1].pos + 1 : 0;
        if (s && s[0] >= min) a.pos = s[0];
      });
      saida.push({ tipo: 'letra', texto: casa ? prox : '', acordes });
      if (casa) i++;
      continue;
    }
    let limpo = '';
    const acordes = [];
    for (const p of l.split(/(\[[^\]]+\])/)) {
      const m = /^\[([^\]]+)\]$/.exec(p);
      if (m && ehAcorde(m[1])) acordes.push({ pos: limpo.length, nome: m[1] }); else limpo += p;
    }
    saida.push({ tipo: 'letra', texto: limpo, acordes });
  }
  while (saida.at(-1)?.tipo === 'vazia') saida.pop();
  return saida;
}

/** "D7  G  (Passagem)" e "( G )" são linhas de acordes: tira o que não é acorde sem mudar as colunas. */
function semRotulo(l) {
  const s = l.replace(/(^|\s)\((?=\s)/g, '$1 ').replace(/\s\)(?=\s|$)/g, '  ').replace(/(^|\s)(\(\p{L}[^()]*\))/gu, (t, e, p) => (ehAcorde(p) ? t : linhaDeAcordes(p.slice(1, -1)) ? e + ' ' + p.slice(1, -1) + ' ' : ' '.repeat(t.length))).trimEnd();
  if (/^\s*\((\p{L}+ \d+|passagem|solo|riff)\)\s*$/iu.test(l)) return ''; // "(Frase 2)" sozinho aponta para uma tablatura
  return s.trim() && linhaDeAcordes(s) ? s : l;
}
/**
 * Tira a cifra do meio do que foi copiado: "Selecionar tudo" traz a página inteira, com menus e a lista de acordes.
 * { cifra, tom } ou null.
 */
export function recortarCifra(texto) {
  const todas = texto.replace(/[\r\u200b-\u200d\u2060\ufeff]/g, '').replace(/\u00a0/g, ' ').split('\n').map(semRotulo), grupos = [];
  const tab = (l) => /^\s*[A-Ga-g][#b]?\s*\|(.*-{2}|[-\d\s|]*(\(\d+x\))?\s*$)/.test(l || ''); // tablatura sai, com sua legenda e os acordes em cima dela
  const linhas = todas.filter((l, i) => !tab(l) && !/^\s*(parte \d+ de \d+|\[tab\b[^\]]*\])\s*$/i.test(l) && !(linhaDeAcordes(l) && tab(todas[i + 1])));
  linhas.forEach((l, i) => {
    if (!linhaDeAcordes(l) && !/^\s*\[(?!ritmo|batida)[^\]]+\]/i.test(l)) return;
    const g = grupos.at(-1);
    if (g && i - g.fim <= 14) g.fim = i; else grupos.push({ ini: i, fim: i });
  });
  // linha de acordes com um verso embaixo é o que distingue a cifra da lista de acordes
  const versos = (g) => { let n = 0; for (let i = g.ini; i <= g.fim; i++) if (linhaDeAcordes(linhas[i]) && /\p{L}{2}/u.test(linhas[i + 1] || '') && !linhaDeAcordes(linhas[i + 1])) n++; return n; };
  const g = grupos.map((x) => ({ ...x, n: versos(x) })).sort((a, b) => b.n - a.n)[0];
  if (!g || g.n < 2) return null;
  let { fim } = g, k = fim;
  while (linhaDeAcordes(linhas[k]) && linhas[k].trim().split(/\s+/).length === 1) k--;
  if (fim - k >= 2) for (fim = k; !linhaDeAcordes(linhas[fim]); fim--); // um acorde por linha: são os desenhos do fim da página
  if (linhas[fim + 1]?.trim()) fim++;
  const antes = linhas.slice(0, g.ini).join('\n'); // com capotraste, os acordes escritos estão no tom da forma: "Tom: Bb (com forma de G)"
  const tom = /\bforma (?:dos acordes )?(?:no tom )?de ([A-G][#b]?m?)(?![\w#])/.exec(antes) || /\b[Tt]om:?\s+([A-G][#b]?m?)(?![\w#])/.exec(antes);
  return { cifra: linhas.slice(g.ini, fim + 1).join('\n'), tom: tom?.[1] || '' };
}

/** Volta das linhas para texto, com os acordes entre colchetes. */
export const escreverCifra = (linhas) => linhas.map((l) => (l.tipo === 'secao' ? `[${l.texto}]`
  : [...l.acordes].sort((a, b) => b.pos - a.pos).reduce((t, a) => t.slice(0, a.pos) + `[${a.nome}]` + t.slice(a.pos), l.texto.padEnd(Math.max(0, ...l.acordes.map((a) => a.pos)))))).join('\n'); // acorde depois do fim do verso precisa do espaço

/** Quanto cada nota aparece nos acordes: a "impressão digital" harmônica da música. */
export function perfilAcordes(linhas) {
  const p = new Array(12).fill(0);
  for (const l of linhas) for (const { nome } of l.acordes) {
    const m = ACORDE.exec(nome), r = classe(m[1], m[2]), q = m[3] || '';
    const menor = /^(m(?!aj)|min|-)/.test(q), dim = /dim|º|°|ø/.test(q);
    p[r] += 1; p[(r + (menor || dim ? 3 : 4)) % 12] += 0.7; p[(r + (dim ? 6 : 7)) % 12] += 0.8;
  }
  return p;
}
export function deduzirTom(linhas) {
  const nomes = linhas.flatMap((l) => l.acordes.map((a) => a.nome));
  if (!nomes.length) return null;
  const p = perfilAcordes(linhas);
  const ponta = (n, peso) => {
    const m = ACORDE.exec(n);
    return { t: classe(m[1], m[2]), modo: /^(m(?!aj)|min|-)/.test(m[3] || '') ? 'menor' : 'maior', peso };
  };
  const pontas = [ponta(nomes[0], 0.15), ponta(nomes.at(-1), 0.25)];
  const escala = { maior: [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1], menor: [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0.5] };
  let melhor = null;
  for (let t = 0; t < 12; t++) for (const modo of ['maior', 'menor']) {
    let s = correlacao(p, escala[modo].map((_, i) => escala[modo][(i - t + 12) % 12]));
    for (const x of pontas) if (x.t === t && x.modo === modo) s += x.peso;
    if (!melhor || s > melhor.s) melhor = { tonica: t, modo, s };
  }
  return { tonica: melhor.tonica, modo: melhor.modo };
}
