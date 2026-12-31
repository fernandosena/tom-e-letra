// Uso educacional/teste — não destinado a produção
// Raspa uma música real e confere os campos; a segunda leitura tem de vir do cache.
import { criarCifraClub } from '../services/scraper/cifraclub.js';

let requisicoes = 0;
const cc = criarCifraClub({ buscar: (...a) => { requisicoes++; return fetch(...a); } }); // cache só em memória: a raspagem é sempre real
const conferir = (ok, texto) => { console.log(`${ok ? 'ok   ' : 'FALHA'} ${texto}`); if (!ok) process.exitCode = 1; };
try {
  const lista = await cc.searchSongs('bohemian rhapsody'), achada = lista.find((m) => m.artist === 'Queen');
  conferir(!!achada, `busca: ${lista.length} resultados, com a do Queen entre eles`);
  if (!achada) throw new Error('Sem a música para continuar.');
  const s = await cc.getSong(achada.url);
  conferir(s.title === 'Bohemian Rhapsody', `título: ${s.title}`);
  conferir(s.artist === 'Queen', `artista: ${s.artist}`);
  conferir(s.lyrics.length > 500 && !/<[a-z]/i.test(s.lyrics), `letra: ${s.lyrics.length} caracteres`);
  conferir(s.chord.length > s.lyrics.length && /\b[A-G][#b]?m?7?\b/.test(s.chord), `cifra: ${s.chord.length} caracteres`);
  conferir(s.url === achada.url, `origem: ${s.url}`);
  const antes = requisicoes;
  await cc.searchSongs('bohemian rhapsody'); await cc.getSong(achada.url);
  conferir(requisicoes === antes, `segunda vez pelo cache: ${requisicoes - antes} requisições novas (${antes} na primeira)`);
} catch (e) { conferir(false, e.message); }
cc.fechar();
