// Sem internet: páginas e buscas inventadas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HINOS, buscarHinos } from '../public/lib/harpa.js';
import { lerCifra } from '../public/lib/cifra.js';
import { paraOApp } from '../public/lib/raspagem.js';
import { criarCifraClub, parseLyricsPage } from '../services/scraper/cifraclub.js';
import { acharNoCifraClub } from '../services/scraper/descobrir.js';

const URL_H = 'https://www.cifraclub.com.br/harpa-crista/hino-teste/';
test('harpa: índice de 1 a 640, em ordem e sem repetir (falta só o 533)', () => {
  assert.deepEqual(HINOS.map(([n]) => n), Array.from({ length: 640 }, (_, i) => i + 1).filter((n) => n !== 533));
  assert.ok(HINOS.every(([, t]) => t.trim().length > 2));
});
test('harpa: busca por número, com o exato primeiro, e por título sem acento', () => {
  assert.deepEqual(buscarHinos('15')[0], [15, 'Conversão']); assert.deepEqual(buscarHinos('conversao')[0], [15, 'Conversão']);
  assert.equal(buscarHinos('').length, 639); assert.equal(buscarHinos('xyzw').length, 0);
});
test('harpa: acha a página pelo número, mesmo com título escrito de outro jeito', async () => {
  const cc = { searchSongs: async (q) => (q === 'harpa crista 5' ? [{ title: 'Outro - 15', artist: 'Harpa Cristã', url: 'x' }, { title: 'Nome Diferente - 5', artist: 'Harpa Cristã', url: URL_H }] : []) };
  assert.equal((await acharNoCifraClub(cc, { title: 'Ó Desce, Fogo Santo - 5', artist: 'Harpa Cristã' })).url, URL_H);
});
test('harpa: hino só com tablatura usa a aba Letra', async () => {
  const letra = '<p>\u200bPrimeiro verso inventado<br>\u200bSegundo verso inventado</p><p>\u200bOutra estrofe<br>\u200bfim</p><p>O maior site do Brasil</p>';
  assert.equal(parseLyricsPage(letra), 'Primeiro verso inventado\nSegundo verso inventado\n\nOutra estrofe\nfim');
  const cc = criarCifraClub({ intervalo: 0, dormir: async () => {}, buscar: async (u) => new Response(u.endsWith('robots.txt') ? '' : u.endsWith('/letra/') ? letra
    : '<h1>Hino Teste</h1><h2>Harpa Cristã</h2><pre><span class="tab">E|--1--2--3--4--|</span></pre>') });
  const m = paraOApp(await cc.getSong(URL_H)); cc.fechar();
  assert.equal(m.internet, true); assert.equal(m.cifraClub, true); assert.ok(m.cifra.startsWith('Primeiro verso'));
  assert.throws(() => paraOApp({ title: 'X', artist: 'Y', url: URL_H, chordNoTabs: '', lyrics: '' }), /não tem a letra/);
});
test('importar: acordes depois do fim do verso continuam separados', () => {
  const m = paraOApp({ title: 'X', artist: 'Y', url: URL_H, chordNoTabs: 'G          F7/Eb  F7\nSalvador' });
  assert.ok(!/\[[^\]]*\[/.test(m.cifra)); assert.deepEqual(lerCifra(m.cifra)[0].acordes.map((a) => a.nome), ['G', 'F7/Eb', 'F7']);
});
