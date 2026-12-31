import test from 'node:test';
import assert from 'node:assert/strict';
import { enderecos, numeroTom } from '../public/lib/cifraclub.js';
import { lerTom } from '../public/lib/cifra.js';

test('Cifra Club: número do tom conferido no site (A=0, D=5, F#=9)', () => {
  for (const [nome, n] of [['A', 0], ['Bb', 1], ['C', 3], ['D', 5], ['F#', 9], ['Ab', 11]]) assert.equal(numeroTom(lerTom(nome).tonica), n);
});
test('Cifra Club: endereço da música já no tom', () => {
  const e = enderecos({ titulo: 'Canção d\'Água (Ao Vivo)', artista: 'João & Zé' }, 2);
  assert.equal(e.pagina, 'https://www.cifraclub.com.br/joao-e-ze/cancao-dagua/?keyShape=5');
  assert.equal(e.busca, 'https://www.cifraclub.com.br/?q=Can%C3%A7%C3%A3o%20d\'%C3%81gua%20Jo%C3%A3o%20%26%20Z%C3%A9');
});
test('Cifra Club: domínio público vai para a busca; sem tom, sem parâmetro', () => {
  const e = enderecos({ titulo: 'Noite Feliz', artista: 'Frei Pedro Sinzig (1876–1952)', dominioPublico: true }, 0);
  assert.equal(e.pagina, null); assert.equal(e.busca, 'https://www.cifraclub.com.br/?q=Noite%20Feliz'); assert.equal(e.tom, 3);
  assert.equal(enderecos({ titulo: 'Um', artista: 'Dois' }).pagina, 'https://www.cifraclub.com.br/dois/um/');
});
