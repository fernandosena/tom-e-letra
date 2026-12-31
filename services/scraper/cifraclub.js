// Uso educacional/teste — não destinado a produção
// Busca músicas no Cifra Club e lê a letra e a cifra das páginas públicas.
import * as cheerio from 'cheerio';
import { lerCifra } from '../../public/lib/cifra.js';
import { criarCliente } from './http.js';

const SITE = 'https://www.cifraclub.com.br/';
const SUGESTOES = 'https://solr.sscdn.co/cc/h2/?q='; // a busca que o próprio site usa no campo de pesquisa
// Índice de letras do Letras (mesmo servidor de busca): daqui sai só o nome da música, nunca a letra.
const POR_LETRA = 'https://solr.sscdn.co/letras/m1/?q=';
const HOSTS = ['www.cifraclub.com.br', 'solr.sscdn.co'];

const limpar = (s) => (s || '').replace(/<[^>]*>/g, '').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();

/** Aceita só páginas de música (/artista/musica/) e tira parâmetros, para o cache não duplicar. */
export function normalizeSongUrl(url) {
  let u; try { u = new URL(url); } catch { throw new Error('Endereço inválido.'); }
  const partes = u.pathname.split('/').filter(Boolean);
  if (!/^https?:$/.test(u.protocol) || !/^(www\.)?cifraclub\.com\.br$/.test(u.hostname) || partes.length !== 2 || !partes.every((p) => /^[\w-]+$/.test(p))) throw new Error('Não é uma música do Cifra Club: ' + url);
  return SITE + partes.join('/') + '/';
}

/** Primeira fonte que trouxer valor; avisa quando a principal deixou de funcionar. */
function escolher(campo, fontes) {
  for (const [i, fonte] of fontes.entries()) {
    const v = fonte();
    if (!v?.length) continue;
    if (i) console.warn(`[scraper] Layout do Cifra Club mudou? "${campo}" veio da fonte alternativa ${i}.`);
    return v;
  }
  throw new Error(`Não encontrei "${campo}" na página: o layout do Cifra Club pode ter mudado.`);
}
/** Dados estruturados (schema.org) da página: mudam menos que as classes do CSS, que são geradas. */
function lerDadosEstruturados($) {
  return $('script[type="application/ld+json"]').get().flatMap((e) => { try { return JSON.parse($(e).text()); } catch { return []; } });
}

const PARTE = /^[ \t]*parte \d+ de \d+[ \t]*$/gim; // legenda de tablatura
const ROTULO = /\(\p{L}+ \d+\)/gu; // "(Frase 2)": aponta para uma tablatura, não é letra
/** Letra pura: tira tablaturas, linhas só de acordes e nomes de seção. */
function parseLyrics($, pre) {
  const copia = pre.clone();
  copia.find('.tab, .tablatura').remove();
  copia.find('b').replaceWith('\u0001'); // marca onde havia acorde
  const linhas = copia.text().replace(/[\r\u200b]/g, '').replace(PARTE, '').split('\n')
    .filter((l) => !l.includes('\u0001') || /\p{L}/u.test(l.replace(/\[[^\]]*\]/g, '')))
    .map((l) => l.replace(/\u0001/g, ''))
    .filter((l) => l.replace(ROTULO, '') === l || /\p{L}{3,}/u.test(l.replace(ROTULO, ''))).map((l) => l.replace(ROTULO, ''));
  return lerCifra(linhas.join('\n')).filter((l) => l.tipo === 'vazia' || (l.tipo === 'letra' && l.texto.trim()))
    .map((l) => l.texto.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function parseSong(html, url) {
  const $ = cheerio.load(html);
  const dados = lerDadosEstruturados($), doTipo = (tipo) => dados.find((d) => [d?.['@type']].flat().includes(tipo));
  const title = escolher('título', [() => limpar(doTipo('MusicComposition')?.name), () => limpar($('h1').first().text()).replace(/\s*\(Cifra verificada\)$/i, '')]);
  const artist = escolher('artista', [() => limpar(doTipo('MusicRecording')?.byArtist?.name), () => limpar($(`h1 ~ a, h1 ~ h2, a[href="${new URL(url).pathname.replace(/[^/]+\/$/, '')}"]`).first().text())]);
  const pre = escolher('cifra', [() => $('pre:has(b[data-chord-name])').first(), () => $('pre:has(b)').first(), () => $('pre').filter((_, e) => /\S/.test($(e).text())).first()]);
  const texto = (el) => el.text().replace(/[\r\u200b]/g, '').split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').trimEnd();
  const chord = texto(pre), semTab = pre.clone(); semTab.find('.tab, .tablatura').remove();
  const chordNoTabs = texto(semTab).replace(ROTULO, (r) => ' '.repeat(r.length)).replace(PARTE, ''); // para acompanhar o canto
  const lyrics = parseLyrics($, pre);
  return { title, artist, lyrics, chord, chordNoTabs, url };
}

/** Aba "Letra": estrofes em parágrafos, um verso por linha. */
export function parseLyricsPage(html) {
  const $ = cheerio.load(html);
  $('br').replaceWith('\n');
  return $('p').get().map((e) => $(e).text()).filter((t) => t.includes('\u200b') || t.trim().includes('\n'))
    .map((t) => t.replace(/[\r\u200b]/g, '').split('\n').map((l) => l.trim()).join('\n').trim()).filter(Boolean).join('\n\n');
}

/** A resposta vem embrulhada em parênteses (JSONP). */
function lerResposta(texto) {
  const r = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1)).response;
  if (!Array.isArray(r?.docs)) throw new Error('A busca do Cifra Club mudou de formato.');
  return r;
}
export function parseSearch(texto) {
  const { docs } = lerResposta(texto);
  const vistos = new Set(), lista = [];
  for (const d of docs) {
    if (!d.m || !d.a || !d.d || !d.u) continue; // artistas e álbuns
    let url; try { url = normalizeSongUrl(`${SITE}${d.d}/${d.u}/`); } catch { continue; }
    if (vistos.has(url)) continue;
    vistos.add(url); lista.push({ title: limpar(d.m), artist: limpar(d.a), url });
  }
  return lista;
}

export function criarCifraClub(opcoes = {}) {
  const cliente = criarCliente({ hosts: HOSTS, ...opcoes });
  return {
    async searchSongs(query) {
      const q = limpar(query).toLowerCase();
      return q ? parseSearch(await cliente.baixar(SUGESTOES + encodeURIComponent(q))) : [];
    },
    /** Trecho de letra → { total, nomes: [{ title, artist }] } das músicas que o contêm. */
    async findNamesByLyrics(trecho) {
      const r = lerResposta(await cliente.baixar(POR_LETRA + encodeURIComponent(limpar(trecho).toLowerCase())));
      return { total: r.numFound, nomes: r.docs.filter((d) => d.t === '2' && d.txt && d.art).map((d) => ({ title: limpar(d.txt), artist: limpar(d.art) })) };
    },
    async getSong(url) {
      const endereco = normalizeSongUrl(url);
      const s = parseSong(await cliente.baixar(endereco), endereco);
      // Só tablatura na página principal: a letra fica na outra aba.
      if (!s.lyrics) try { s.lyrics = parseLyricsPage(await cliente.baixar(endereco + 'letra/')); } catch (e) { console.warn('[scraper] Sem letra: ' + e.message); }
      return s;
    },
    fechar: cliente.fechar,
  };
}
