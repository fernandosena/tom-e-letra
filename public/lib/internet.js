// Busca de letras fora da lista no LRCLIB, base aberta para aplicativos (https://lrclib.net/docs).
// Ela procura por nome, não por trecho: por isso testamos frases do canto como se fossem o
// nome e só aceitamos o resultado cuja letra combina com o que foi cantado.
import { palavras, comparar, fraca } from './letra.js';

const URL_BASE = 'https://lrclib.net/api/search?q=';
let esperarAte = 0;
// O app é usado em igreja: versões com palavrão não entram nos resultados.
const IMPROPRIAS = /^(porra|caralho|puta|putas|putaria|foder|foda|fodase|fuder|buceta|piroca|cu|merda|viado|xota|xoxota|bunda|vagabunda|fuck|fucking|bitch|shit|pussy|nigga)$/;

export async function buscarLetras(consulta) {
  if (Date.now() < esperarAte) throw new Error('A busca está ocupada. Tente de novo em instantes.');
  let r;
  try { r = await fetch(URL_BASE + encodeURIComponent(consulta), { signal: AbortSignal.timeout(10000), headers: { 'Lrclib-Client': 'TomELetra v1.0' } }); }
  catch { throw new Error('Sem conexão com a internet.'); }
  if (r.status === 429) esperarAte = Date.now() + (Number(r.headers.get('retry-after')) || 30) * 1300;
  if (!r.ok) throw new Error('A busca na internet não respondeu.');
  const vistos = new Set(), lista = [];
  for (const x of await r.json()) {
    const letra = (x.plainLyrics || '').replace(/\r/g, '').trim(), chave = palavras(x.trackName + ' ' + x.artistName).join(' ');
    const toks = palavras(letra);
    if (vistos.has(chave) || toks.length < 12 || toks.some((p) => IMPROPRIAS.test(p))) continue;
    vistos.add(chave);
    lista.push({ id: 'net-' + x.id, titulo: x.trackName, artista: x.artistName, tom: '', cifra: letra, internet: true });
  }
  return lista;
}

/** Frases do canto com mais cara de nome de música: as repetidas (refrão) e as mais longas primeiro. */
export function frasesParaBuscar(texto) {
  const p = palavras(texto), conta = new Map();
  for (const n of [5, 4, 3, 2]) for (let i = 0; i + n <= p.length; i++) {
    const g = p.slice(i, i + n), fortes = g.filter((x) => !fraca(x)).length;
    if (!fortes || (n === 2 && fortes < 2) || fraca(g.at(-1))) continue;
    const k = g.join(' ');
    conta.set(k, (conta.get(k) || 0) + 1);
  }
  const valor = ([k, v]) => { const n = k.split(' ').length; return 3 * (v - 1) + [0, 0, 1, 2, 1.8, 1][n] + 0.3 * k.split(' ').filter((x) => !fraca(x)).length; };
  return [...conta].sort((a, b) => valor(b) - valor(a)).map(([k]) => k);
}

/** Mesma música em outra gravação? Compara um pedaço de uma letra com a outra inteira. */
export const mesmaLetra = (a, b) => { const x = palavras(a).slice(0, 30); return comparar(x, palavras(b)).certas >= 0.6 * x.length; };

/** Pot-pourri, ao vivo e versões têm nome comprido ou letra emendada: valem menos que a gravação simples. */
const simples = (m) => -palavras(m.titulo).length - 8 * /[\/|;]|medley|pot[- ]?pourri/i.test(m.titulo) - 3 * /ao vivo|live|cover|remix|feat|playback|karaok/i.test(m.titulo) - palavras(m.cifra).length / 100;

/**
 * Procura a música de um trecho cantado. memoria guarda as frases já consultadas e as letras
 * recebidas, para somar provas entre um trecho e outro.
 * Devolve { certa }: a música provada pelo canto, ou null.
 */
export async function descobrir(texto, memoria = {}, limite = 6) {
  memoria.tentadas ??= new Set(); memoria.letras ??= new Map();
  const ouvidas = palavras(texto);
  if (ouvidas.length < 2) return { certa: null };
  const frases = frasesParaBuscar(texto).filter((f) => !memoria.tentadas.has(f)).slice(0, limite);
  frases.forEach((f) => memoria.tentadas.add(f));
  // Duas de cada vez: a base bloqueia por um tempo quem pede demais.
  const recebidas = [];
  for (let i = 0; i < frases.length && Date.now() >= esperarAte; i += 2) recebidas.push(...(await Promise.all(frases.slice(i, i + 2).map((f) => buscarLetras(f).catch(() => { memoria.tentadas.delete(f); return []; })))).flat());
  for (const m of recebidas) if (!memoria.letras.has(m.id)) memoria.letras.set(m.id, { musica: m });
  const vez = memoria.vez = (memoria.vez || 0) + 1, achadas = [];
  for (const x of memoria.letras.values()) {
    const c = comparar(ouvidas, palavras(x.musica.cifra));
    // Louvores dividem muito vocabulário (Senhor, Jesus, te adorar): ou um verso inteiro bate
    // de uma vez, ou a mesma letra bate bem em dois trechos diferentes do canto.
    const verso = c.fortes >= 5 && c.pontos >= 5 && c.certas >= 0.4 * Math.min(30, ouvidas.length);
    const bom = c.fortes >= 3 && c.pontos >= 3 && c.certas >= 0.25 * Math.min(30, ouvidas.length);
    const antes = x.vez === vez - 1 || x.vez === vez - 2 ? x.nota : 0;
    if (verso || (bom && antes)) achadas.push({ musica: x.musica, ...c, total: c.pontos + antes });
    if (bom) { x.vez = vez; x.nota = c.pontos; }
  }
  achadas.sort((a, b) => b.total + 0.1 * simples(b.musica) - a.total - 0.1 * simples(a.musica));
  // Outra música quase tão parecida: ainda é cedo para escolher.
  const um = achadas[0], rival = um && achadas.find((x) => x !== um && !mesmaLetra(um.musica.cifra, x.musica.cifra) && !mesmaLetra(x.musica.cifra, um.musica.cifra));
  return { certa: um && (!rival || um.total >= 1.4 * rival.total) ? um : null };
}
