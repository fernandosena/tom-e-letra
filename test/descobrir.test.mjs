// Sem internet: letras inventadas e um Cifra Club de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pedacos, acharNoCifraClub, descobrirPeloCanto } from '../services/scraper/descobrir.js';
import { paraOApp } from '../public/lib/raspagem.js';
import { enderecos } from '../public/lib/cifraclub.js';
import { lerCifra, transpor } from '../public/lib/cifra.js';

const LETRA = 'o barco azul navega devagar pela manhã dourada levando cartas antigas para minha irmã distante que espera sentada na varanda florida ouvindo pássaros cantarem canções esquecidas';
const URL_M = 'https://www.cifraclub.com.br/banda-teste/barco-azul/';
const falso = (extra = {}) => {
  const pedidos = [];
  return { pedidos,
    findNamesByLyrics: async (q) => { pedidos.push(q); return LETRA.normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q) ? { total: 3, nomes: [{ title: 'Barco Azul', artist: 'Banda Teste' }] } : { total: 0, nomes: [] }; },
    searchSongs: async () => [{ title: 'Barco Azul', artist: 'Outra', url: URL_M.replace('banda-teste', 'outra') }, { title: 'Barco Azul (Ao Vivo)', artist: 'Banda Teste', url: URL_M }],
    getSong: async (url) => ({ title: 'Barco Azul', artist: 'Banda Teste', lyrics: LETRA, chord: '', chordNoTabs: '', url }), ...extra };
};
test('canto: divide em pedaços separados, para um erro não estragar todos', () => {
  const p = pedacos(LETRA); assert.ok(p.length >= 4 && p.length <= 8);
  assert.ok(p.some((q) => !q.includes('barco')) && p.every((q) => q.split(' ').length <= 8));
  assert.deepEqual(pedacos('o que'), []); assert.deepEqual(pedacos('barco azul navega'), ['barco azul navega']);
});
test('canto: acha o nome pela letra, procura no Cifra Club e confere, mesmo com palavras erradas', async () => {
  const cc = falso(), r = await descobrirPeloCanto(cc, LETRA.replace('navega', 'mesa').replace('cartas', 'porta').replace('varanda', 'cadeira'));
  assert.equal(r.certa?.url, URL_M); assert.ok(r.certa.posicao > 10);
});
test('canto: letra que não combina vira só sugestão', async () => {
  const r = await descobrirPeloCanto(falso({ getSong: async (url) => ({ title: 'Barco Azul', artist: 'X', lyrics: 'nada disso aparece aqui dentro', chordNoTabs: '', url }) }), LETRA);
  assert.equal(r.certa, null); assert.equal(r.sugestoes[0].url, URL_M);
});
test('canto: prefere a página do mesmo artista e aceita não encontrar', async () => {
  assert.equal((await acharNoCifraClub(falso(), { title: 'Barco Azul', artist: 'Banda Teste' })).url, URL_M);
  assert.equal(await acharNoCifraClub(falso({ searchSongs: async () => [{ title: 'Nada a ver', artist: 'X', url: URL_M }] }), { title: 'Barco Azul', artist: 'Banda Teste' }), null);
});
test('importar: a cifra do site vira o formato do app, transponível e editável', () => {
  const m = paraOApp({ title: 'Barco Azul', artist: 'Banda Teste', url: URL_M, chordNoTabs: '[Refrão]\nG       D/F#\nO barco azul navega' });
  assert.equal(m.id, 'cc-banda-teste--barco-azul'); assert.equal(m.cifra, '[Refrão]\n[G]O barco [D/F#]azul navega');
  assert.deepEqual(lerCifra(m.cifra)[1].acordes.map((a) => transpor(a.nome, 2, false)), ['A', 'E/G#']);
  assert.equal(enderecos(m, 2).pagina, URL_M + '?keyShape=5');
});
