// O raspador do aplicativo, sem internet: acesso nativo e armazenamento de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarNativo, criarNoCelular } from '../services/scraper/celular.js';
import { abrirCacheSqlite } from '../services/scraper/cache-sqlite.js';

test('celular: o acesso nativo imita o fetch, inclusive JSON já lido e redirecionamento', async () => {
  const b = buscarNativo({ request: async (o) => { assert.equal(o.disableRedirects, true); return o.url.endsWith('a') ? { status: 200, data: { x: 1 }, headers: {} } : { status: 302, data: '', headers: { Location: '/c' } }; } });
  assert.equal(await (await b('https://x/a', { headers: {} })).text(), '{"x":1}');
  assert.equal((await b('https://x/b', { headers: {} })).headers.get('location'), '/c');
});
test('celular: busca sozinho, guarda no aparelho e se identifica sem acento', async () => {
  const m = new Map(), pedidos = [];
  globalThis.caches = { open: async () => ({ match: async (u) => m.get(u)?.clone(), put: async (u, r) => { m.set(u, r); } }) };
  const http = { request: async (o) => { pedidos.push(o); return { status: 200, headers: {}, data: o.url.endsWith('robots.txt') ? '' : '({"response":{"docs":[{"m":"Canção","a":"Banda","d":"banda","u":"cancao"}]}})' }; } };
  const espera = [{ title: 'Canção', artist: 'Banda', url: 'https://www.cifraclub.com.br/banda/cancao/' }];
  assert.deepEqual(await criarNoCelular(http).searchSongs('canção'), espera); assert.equal(pedidos.length, 2);
  assert.match(pedidos[0].headers['user-agent'], /^TomELetra[\x20-\x7e]+$/);
  assert.deepEqual(await criarNoCelular(http).searchSongs('canção'), espera); assert.equal(pedidos.length, 2); // outro início do app: vem do aparelho
});
test('cache em SQLite guarda e devolve', () => { const c = abrirCacheSqlite(':memory:'); c.guardar('u', 'corpo', 5); assert.equal(c.ler('u').corpo, 'corpo'); assert.equal(c.ler('v'), undefined); c.fechar(); });
test('celular: reconhece pelo canto sem pedir a página da música ao site', async () => {
  const letra = 'o barco azul navega sereno pela madrugada\nlevando saudade daquela menina encantada\nque canta baixinho na beira da estrada', pedidos = [];
  globalThis.caches = { open: async () => ({ match: async () => undefined, put: async () => {} }) };
  const http = { request: async (o) => { pedidos.push(new URL(o.url).host + new URL(o.url).pathname); return { status: 200, headers: {}, data: o.url.endsWith('robots.txt') ? '' : o.url.includes('/letras/') ? '({"response":{"numFound":1,"docs":[{"t":"2","txt":"Barco Azul","art":"Banda","m":"Barco Azul","a":"Banda","d":"banda","u":"barco-azul","dns":"banda","url":"barco-azul"}]}})' : '({"response":{"docs":[{"m":"Barco Azul","a":"Banda","d":"banda","u":"barco-azul"}]}})' }; } };
  const c = criarNoCelular(http, async () => [{ titulo: 'Barco Azul', artista: 'Banda', cifra: letra }], { intervalo: 0 }); // sem site de verdade, sem espera
  const s = await c.lerLetra({ title: 'Barco Azul - 12', artist: 'Banda', url: 'https://www.cifraclub.com.br/banda/barco-azul/' });
  assert.equal(s.lyrics, letra); assert.equal(s.soLetra, true);
  const r = await c.descobrir(letra); assert.ok(!pedidos.some((p) => p.startsWith('www.cifraclub.com.br')));
  assert.equal(r.certa?.title, 'Barco Azul');
});
