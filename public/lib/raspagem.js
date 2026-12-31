// Letra e cifra do Cifra Club. No navegador quem acessa o site é o servidor. No aplicativo, os hinos já vêm prontos
// (hinario.js); das outras músicas o celular traz a letra, de outra fonte, porque o site recusa o pedido da página.
import { lerCifra, escreverCifra, recortarCifra } from './cifra.js';
import { buscarLetras } from './internet.js';

export const AVISO_BUSCA = 'Não foi possível buscar no Cifra Club. Tente novamente.';
export const AVISO_MUSICA = 'Não foi possível carregar a música. Tente novamente.';

export const SEM_INTERNET = 'Sem conexão com a internet. As músicas do histórico continuam abrindo.';

let celular = null;
export function buscarPeloCelular(http) { celular = import('../vendor/raspador.js').then((m) => m.criarNoCelular(http, buscarLetras)); celular.catch((e) => console.error(e)); }
async function noCelular(usar, aviso) {
  try { return await usar(await celular); }
  catch (e) { console.warn('[scraper] ' + e.message); throw new Error(navigator.onLine === false || /Falha de rede/.test(e.message) ? SEM_INTERNET : aviso); }
}
/** O prazo é longo porque o servidor espera a vez de cada pedido e tenta de novo quando a rede falha. */
async function pedir(url, aviso) {
  let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(90000) }); } catch { throw new Error(aviso); }
  if (r.ok) try { return await r.json(); } catch { /* resposta cortada: vale o aviso abaixo */ }
  throw new Error(aviso);
}
export const searchSongs = (termo) => (celular ? noCelular((c) => c.searchSongs(termo), AVISO_BUSCA) : pedir(`api/cifraclub/busca?q=${encodeURIComponent(termo)}`, AVISO_BUSCA));
export const getSong = (url) => (celular ? Promise.reject(new Error(AVISO_MUSICA)) : pedir(`api/cifraclub/musica?url=${encodeURIComponent(url)}`, AVISO_MUSICA));
const SEM_LETRA = 'Não consegui trazer esta música. Tente outra versão da lista.';
/** No aplicativo: só a letra, de outra fonte. */
export async function lerSoLetra(m) { const s = await noCelular((c) => c.lerLetra(m), SEM_LETRA); if (!s) throw new Error(SEM_LETRA); return s; }
/** Procura pela letra: { certa, provavel, sugestoes } (ver services/scraper/descobrir.js). */
export const descobrirNoCifraClub = (texto) => (celular ? noCelular((c) => c.descobrir(texto), AVISO_BUSCA) : pedir(`api/cifraclub/descobrir?texto=${encodeURIComponent(texto)}`, AVISO_BUSCA));

const SEM_PAGINA = 'Não encontrei a cifra desta música no Cifra Club.';
/** Nome e artista → página no Cifra Club. */
export async function acharPagina(m) {
  const p = await (celular ? noCelular((c) => c.acharPagina(m), SEM_PAGINA) : pedir(`api/cifraclub/pagina?${new URLSearchParams({ title: m.title, artist: m.artist })}`, SEM_PAGINA));
  if (!p) throw new Error(SEM_PAGINA);
  return p;
}

export const idDaPagina = (url) => 'cc-' + new URL(url).pathname.split('/').filter(Boolean).join('--');
/** Texto copiado da página → a mesma forma que o servidor devolve; null se não houver cifra nele. */
export function daCopia(texto, m) {
  const c = recortarCifra(texto);
  return c && { title: m.title, artist: m.artist, url: m.url, chordNoTabs: c.cifra, lyrics: '', tom: c.tom };
}
/** Página do Cifra Club → música no formato do app: [acordes] dentro da letra, pronta para mudar o tom e editar. */
export function paraOApp(s) {
  const linhas = lerCifra(s.chordNoTabs), cifrada = linhas.some((l) => l.acordes.length);
  if (!cifrada && !s.lyrics) throw new Error('O Cifra Club não tem a letra nem a cifra desta música.');
  return {
    id: idDaPagina(s.url),
    titulo: s.title, artista: s.artist, tom: s.tom || '', cifra: cifrada ? escreverCifra(linhas) : s.lyrics, url: s.url, ...(!s.soLetra && { cifraClub: true }),
    ...(!cifrada && { internet: true }), // só a letra: o app deduz os acordes enquanto ouve
  };
}
