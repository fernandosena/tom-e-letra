// Sem internet: páginas inventadas e relógio falso.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarCliente, lerRobots, permitido, USER_AGENT } from '../services/scraper/http.js';
import { criarCifraClub, normalizeSongUrl, parseSong } from '../services/scraper/cifraclub.js';
import { criarServidor } from '../server.mjs';

const URL_MUSICA = 'https://www.cifraclub.com.br/banda-teste/cancao-teste/';
const LD = '<script type="application/ld+json">{"@type":["MusicRecording","Article"],"byArtist":{"name":"Banda  Teste"}}</script><script type="application/ld+json">{"@type":"MusicComposition","name":"Canção Teste"}</script>';
const CIFRA = `<pre><div>[Intro] <b data-chord-name="G">G</b>  <b data-chord-name="C">C</b>

</div><div class="tabs"><span class="tab">Parte 1 de 1
E|--0--2--3--0--|
</span></div><div>[Verso]
<b data-chord-name="G">G</b>        <b data-chord-name="D">D</b>
Linha um da canção
(Frase 2)
Linha dois &amp; final</div></pre>`;
const PAGINA = `<html>${LD}<h1>Canção Teste <span>(Cifra verificada)</span></h1><h2><a href="/banda-teste/">Banda Teste</a></h2>${CIFRA}</html>`;
const BUSCA = '({"response":{"docs":[{"t":"1","a":"Banda Teste","d":"banda-teste"},{"t":"2","m":"Canção Teste","a":"Banda Teste","d":"banda-teste","u":"cancao-teste"}]}})';
const semEspera = { dormir: async () => {}, intervalo: 0 };
const rede = (paginas = {}) => {
  const pedidos = [];
  const buscar = async (url, op) => {
    pedidos.push({ url, op });
    if (url.endsWith('/robots.txt')) return new Response(paginas.robots ?? 'User-agent: *\nDisallow: /api/');
    if (url.includes('solr')) return new Response(BUSCA);
    return paginas.musica ? paginas.musica(pedidos) : new Response(PAGINA);
  };
  return { buscar, pedidos };
};

test('scraper: página vira título, artista, letra pura e cifra alinhada', () => {
  const s = parseSong(PAGINA, URL_MUSICA);
  assert.equal(s.title, 'Canção Teste'); assert.equal(s.artist, 'Banda Teste'); assert.equal(s.url, URL_MUSICA);
  assert.equal(s.lyrics, 'Linha um da canção\nLinha dois & final');
  assert.ok(s.chord.includes('[Verso]\nG        D\nLinha um da canção')); assert.ok(s.chord.includes('E|--0--2--3--0--|'));
});
test('scraper: sem os dados estruturados usa os seletores alternativos e avisa', (t) => {
  const avisos = t.mock.method(console, 'warn', () => {});
  const s = parseSong(PAGINA.replace(LD, '').replaceAll(/ data-chord-name="\w"/g, ''), URL_MUSICA);
  assert.deepEqual([s.title, s.artist], ['Canção Teste', 'Banda Teste']); assert.equal(avisos.mock.callCount(), 3);
  assert.throws(() => parseSong('<h1>Só título</h1>', URL_MUSICA), /layout/);
});
test('scraper: só aceita endereço de música do Cifra Club', () => {
  assert.equal(normalizeSongUrl('http://cifraclub.com.br/banda-teste/cancao-teste/?key=1#x'), URL_MUSICA);
  for (const u of ['http://localhost/a/b/', 'https://cifraclub.com.br.mal.com/a/b/', 'https://www.cifraclub.com.br/a/', 'file:///a/b', null]) assert.throws(() => normalizeSongUrl(u));
});
test('scraper: segunda vez vem do cache; pedidos iguais ao mesmo tempo viram um só', async () => {
  const { buscar, pedidos } = rede(), cc = criarCifraClub({ buscar, ...semEspera });
  assert.deepEqual(await cc.searchSongs('Canção  Teste'), [{ title: 'Canção Teste', artist: 'Banda Teste', url: URL_MUSICA }]);
  await Promise.all([cc.getSong(URL_MUSICA), cc.getSong(URL_MUSICA)]);
  assert.equal(pedidos.length, 4); // robots.txt de cada host, busca e música
  assert.equal(pedidos[0].op.headers['user-agent'], USER_AGENT);
  await cc.searchSongs('canção teste'); await cc.getSong(URL_MUSICA);
  assert.equal(pedidos.length, 4); cc.fechar();
});
test('scraper: falha de rede tenta de novo após 1, 2 e 4 s e então desiste', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const esperas = [], { buscar, pedidos } = rede({ musica: () => { throw new TypeError('fetch failed'); } });
  const cc = criarCifraClub({ buscar, intervalo: 0, dormir: async (ms) => { esperas.push(ms); } });
  await assert.rejects(cc.getSong(URL_MUSICA), /Falha de rede/);
  assert.deepEqual(esperas, [1000, 2000, 4000]); assert.equal(pedidos.length, 5); cc.fechar();
});
test('scraper: no máximo uma requisição por intervalo', async () => {
  const quando = [], c = criarCliente({ hosts: ['x.test'], intervalo: 120, buscar: async (u) => { quando.push(performance.now()); return new Response(u.endsWith('robots.txt') ? '' : 'ok'); } });
  await Promise.all([c.baixar('https://x.test/a'), c.baixar('https://x.test/b')]);
  for (let i = 1; i < quando.length; i++) assert.ok(quando[i] - quando[i - 1] >= 115); // folga do relógio
  c.fechar();
});
test('scraper: obedece ao robots.txt e não segue redirecionamento para outro site', async () => {
  const r = lerRobots('User-agent: Outro\nDisallow: /\n\nUser-agent: *\nDisallow: /a/\nAllow: /a/b\nDisallow: *x=1*');
  assert.deepEqual(['/a/c', '/a/b', '/z?x=1', '/z'].map((c) => permitido(r, c)), [false, true, false, true]);
  const proibida = rede({ robots: 'User-agent: *\nDisallow: /' }), a = criarCifraClub({ buscar: proibida.buscar, ...semEspera });
  await assert.rejects(a.getSong(URL_MUSICA), /robots/); assert.equal(proibida.pedidos.length, 1); a.fechar();
  const desvio = rede({ musica: () => new Response('', { status: 302, headers: { location: 'http://127.0.0.1/' } }) }), b = criarCifraClub({ buscar: desvio.buscar, ...semEspera });
  await assert.rejects(b.getSong(URL_MUSICA), /fora dos sites/); assert.equal(desvio.pedidos.length, 2); b.fechar();
});
test('servidor: rotas do Cifra Club devolvem mensagem amigável quando a raspagem falha', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const cc = { searchSongs: async () => [], getSong: async () => { throw new Error('detalhe interno'); } };
  const s = criarServidor(':memory:', cc), h = http.createServer(s.tratar);
  await new Promise((r) => h.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${h.address().port}/api/cifraclub/`;
  assert.deepEqual(await (await fetch(u + 'busca?q=teste')).json(), []);
  const r = await fetch(u + 'musica?url=' + encodeURIComponent(URL_MUSICA));
  assert.equal(r.status, 502); assert.equal((await r.json()).erro, 'Não foi possível carregar a música. Tente novamente.');
  assert.equal((await fetch(u + 'musica?url=http://localhost/a/b')).status, 400);
  h.closeAllConnections(); h.close(); s.fechar();
});
