// Letras inventadas: nada aqui vem do site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarHinario } from '../public/lib/hinario.js';
import { palavras } from '../public/lib/letra.js';

const url = (n) => `https://www.cifraclub.com.br/harpa-crista/teste-${n}/`;
const h = criarHinario({
  7: { titulo: 'Barco - 7', tom: 'G', cifra: '[G]Navega o barco pela [C]noite escura\n[D]Procura o porto da ci[G]dade antiga', url: url(7) },
  8: { titulo: 'Campo - 8', tom: 'D', cifra: '[D]Floresce o campo quando chega a chuva\n[A]Colhendo trigo para a mesa farta', url: url(8) },
  9: { titulo: 'Sem acordes - 9', tom: '', cifra: 'Somente verso', url: url(9), internet: true },
});
test('hinário: abre pelo número ou pelo endereço, com crédito e tom', () => {
  const m = h.pronto({ hino: 7 });
  assert.equal(m.tom, 'G'); assert.equal(m.cifraClub, true); assert.equal(m.url, url(7)); assert.equal(m.hino, 7); assert.ok(!m.internet);
  assert.equal(h.pronto({ url: url(8) }).hino, 8); assert.equal(h.pronto({ hino: 9 }).internet, true);
  assert.equal(h.pronto({ hino: 533 }), null); assert.equal(h.pronto({}), null);
});
test('hinário: reconhece o hino cantado, mesmo com acorde no meio da palavra e erros de escuta', () => {
  const r = h.cantado(palavras('navega barco pela noite escura procura o ponto da cidade antiga'));
  assert.equal(r?.musica.hino, 7);
  assert.equal(h.cantado(palavras('hoje fui comprar pão na padaria perto de casa')), null);
  assert.equal(h.cantado([]), null);
});
test('hinário vazio não quebra', () => { const v = criarHinario({}); assert.equal(v.pronto({ hino: 1 }), null); assert.equal(v.cantado(['barco']), null); });
