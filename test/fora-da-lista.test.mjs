import test from 'node:test';
import assert from 'node:assert/strict';
import { descobrir, frasesParaBuscar, buscarLetras } from '../public/lib/internet.js';
import { deduzirAcordes } from '../public/lib/harmonia.js';
import { escreverCifra, lerCifra } from '../public/lib/cifra.js';
import { DetectorTom, RastreadorTom } from '../public/lib/tom.js';
import { Identificador, palavras } from '../public/lib/letra.js';
import { cena } from './cenas.mjs';
import iniciais from '../musicas-iniciais.mjs';
const letra = lerCifra(iniciais[0].cifra).map((l) => l.texto).join('\n');
globalThis.fetch = async (u) => ({ ok: true, status: 200, headers: new Map(), json: async () => (/foi%20na%20cruz/.test(u)
  ? [{ id: 1, trackName: 'Outra', artistName: 'X', plainLyrics: 'uma letra bem diferente que fala de mar e de sol e de vento nas tardes' }, { id: 3, trackName: 'Foi na Cruz', artistName: 'Z', plainLyrics: letra + ' porra' }, { id: 2, trackName: 'Foi na Cruz', artistName: 'Y', plainLyrics: letra }] : []) });
test('acha pela letra cantada e recusa fala', async () => {
  const r = await descobrir('foi na cruz foi na cruz onde um dia eu vi meu passado castigado em jesus');
  assert.equal(r.certa.musica.id, 'net-2');
  const f = await descobrir('irmãos hoje foi na cruz que pensei quando saí de casa para o trabalho bem cedo'); assert.equal(f.certa, null);
  assert.equal((await buscarLetras('foi na cruz')).length, 2);
  assert.ok(frasesParaBuscar('noite feliz noite feliz o senhor').slice(0, 3).includes('noite feliz'));
});
test('trecho curto só vale quando dois pedaços do canto concordam', async () => {
  const memoria = {}, a = await descobrir('casa mesa livro foi na cruz porta janela foi na cruz onde um dia eu', memoria);
  assert.equal(a.certa, null);
  const b = await descobrir('rua chuva pedra foi na cruz vento telha foi na cruz onde um dia eu', memoria);
  assert.equal(b.certa?.musica.id, 'net-2');
});
// Saídas reais do reconhecedor embutido para canções inventadas, que não estão na lista.
test('canto fora da lista não vira música da lista', () => {
  const idf = new Identificador(iniciais.map((m) => ({ id: m.id, palavras: lerCifra(m.cifra).flatMap((l) => (l.tipo === 'letra' ? palavras(l.texto) : [])) })));
  for (const t of ['eu vi sou vi', 'eu não sou que vi jesus os dia vi tua com foi', 'eu vi meu for eu vi foi sem teu', 'não ali jesus sua e', 'e o meu em sem em', 'vêm sou eu vivo', 'fiz deus céus o luz e jesus', 'o bem o sou o']) {
    const p = palavras(t); for (let n = 1; n <= p.length; n++) assert.ok(!idf.identificar(p.slice(0, n)).certeza, t);
  }
  assert.equal(idf.identificar(palavras('cego andei e vi que longe do meu sou mas do céu ele desceu e seu sangue verteu')).lista[0].id, 'dp-foi-na-cruz');
  assert.ok(idf.identificar(palavras('cego andei e vi que longe do meu sou mas do céu ele desceu e seu sangue verteu')).certeza);
});
test('deduz acordes trocando no lugar certo', () => {
  const c = (...n) => { const v = new Float64Array(12); for (const x of n) v[x] = 3; return v; };
  const a = deduzirAcordes([c(0, 4, 7), c(0, 4, 7), null, c(5, 9, 0), c(5, 9, 0), c(7, 11, 2), c(7, 11, 2), c(0, 4, 7), c(0, 4, 7)], { tonica: 0, modo: 'maior' });
  assert.deepEqual(a.map((x) => x.raiz).filter((_, i) => i !== 2), [0, 0, 5, 5, 7, 7, 0, 0]);
});
test('cifra vai e volta sem perder acordes', () => { for (const m of iniciais) assert.deepEqual(lerCifra(escreverCifra(lerCifra(m.cifra))), lerCifra(m.cifra)); });
test('silêncio com zumbido depois do canto não muda o tom', () => {
  const x = cena({ tonica: 2, modo: 'maior', banda: 0.2, seg: 16 }), d = new DetectorTom(), r = new RastreadorTom(); let e;
  for (let i = 0; i < x.length; i += 8000) { d.processar(x.subarray(i, i + 8000)); e = r.ouvir(d.tirarBloco()); }
  assert.equal(e.tonica, 2);
  const z = Float32Array.from({ length: 60 * 16000 }, (_, i) => 0.003 * (Math.sin(2 * Math.PI * 185 * i / 16000) + Math.sin(2 * Math.PI * 247 * i / 16000)));
  for (let i = 0; i < z.length; i += 8000) { d.processar(z.subarray(i, i + 8000)); e = r.ouvir(d.tirarBloco()); }
  assert.equal(e.tonica, 2); assert.ok(e.confianca > 0.9);
});
