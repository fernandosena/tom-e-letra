// Uso educacional/teste — não destinado a produção
// A busca dentro do aplicativo Android, sem computador nem cabo. O site recusa (403) que o aplicativo baixe a
// página da música, e isso é respeitado: aqui se acham o nome e o endereço; a letra vem do LRCLIB,
// e o app deduz os acordes.
// `npm run apk` junta este arquivo e suas dependências em public/vendor/raspador.js.
import { palavras, comparar } from '../../public/lib/letra.js';
import { criarCifraClub } from './cifraclub.js';
import { acharNoCifraClub, descobrirPeloCanto, simples, parecido } from './descobrir.js';

/** O acesso nativo do Capacitor, com a mesma cara do fetch que o raspador usa (o fetch do WebView é barrado por CORS). */
export function buscarNativo(http) {
  return async (url, { headers }) => {
    const r = await http.request({ url, method: 'GET', headers, responseType: 'text', disableRedirects: true, connectTimeout: 10000, readTimeout: 10000 });
    const cab = Object.fromEntries(Object.entries(r.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    return { status: r.status, headers: { get: (k) => cab[k.toLowerCase()] ?? null }, text: async () => (typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '')) };
  };
}
/** Páginas já lidas ficam no armazenamento do aplicativo. */
async function lerCache(url) { const r = await (await caches.open('raspagem')).match(url); return r && { corpo: await r.text(), quando: Number(r.headers.get('x-quando')) }; }
async function guardarCache(url, corpo, quando) { await (await caches.open('raspagem')).put(url, new Response(corpo, { headers: { 'x-quando': String(quando) } })); }

export function criarNoCelular(http, buscarLetras, opcoes = {}) {
  const cc = criarCifraClub({
    buscar: buscarNativo(http), cache: { ler: lerCache, guardar: guardarCache, fechar() {} },
    agente: 'TomELetra/1.0 (projeto educacional; uso nao comercial)', // o Android recusa acento em cabeçalho
    ...opcoes,
  });
  /** Só a letra, no formato de uma página do Cifra Club; null se não achar a mesma música. */
  async function lerLetra(m, ouvidas) {
    const titulo = simples(m.title).replace(/ \d{1,3}$/, ''), artista = simples(m.artist);
    const l = (await buscarLetras(`${titulo} ${artista}`)).filter((x) => parecido(simples(x.titulo), titulo)), bate = (y) => comparar(ouvidas, palavras(y.cifra)).pontos;
    // as gravações mudam a letra: vale a que mais bate com o que foi cantado
    const x = ouvidas ? l.slice(0, 8).sort((a, b) => bate(b) - bate(a))[0] : l.find((y) => parecido(simples(y.artista), artista)) || l[0];
    return x ? { title: m.title, artist: m.artist, url: m.url, lyrics: x.cifra, chordNoTabs: '', soLetra: true } : null;
  }
  const paraConferir = { searchSongs: cc.searchSongs, findNamesByLyrics: cc.findNamesByLyrics, getSong: (_, m, ouvidas) => lerLetra(m, ouvidas) };
  return {
    searchSongs: (q) => cc.searchSongs(q), lerLetra: (m) => lerLetra(m),
    acharPagina: (m) => acharNoCifraClub(cc, m), descobrir: (texto) => descobrirPeloCanto(paraConferir, texto),
  };
}
