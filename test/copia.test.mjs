// A cifra copiada à mão da página, com tudo o que "Selecionar tudo" traz junto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { daCopia, paraOApp } from '../public/lib/raspagem.js';
import { recortarCifra, lerCifra } from '../public/lib/cifra.js';

const CIFRA = '[Intro] G  C  D\n\n[Primeira Parte]\n\nG              C\nverso inventado para o teste\n       D          G\nsegunda linha do verso\n\nC          G\noutra linha qualquer\n   D       G\nfinal da canção';
const PAGINA = `Cifra Club\nEntrar\nMúsicas\nBarco Azul\nBanda\nTom: G\nViolão\n\n${CIFRA}\n\nComposição de Alguém\nRepetir\nAcordes\nG\nC\nD\nEnviar\nTermos de uso`;
const M = { title: 'Barco Azul', artist: 'Banda', url: 'https://www.cifraclub.com.br/banda/barco-azul/' };

test('cópia: a página inteira vira só a cifra, com o tom', () => {
  const r = recortarCifra(PAGINA); assert.equal(r.tom, 'G');
  assert.deepEqual(lerCifra(r.cifra), lerCifra(CIFRA));
});
test('cópia: só o trecho da cifra também serve, com quebras do Windows', () => {
  assert.deepEqual(lerCifra(recortarCifra(CIFRA.replace(/\n/g, '\r\n')).cifra), lerCifra(CIFRA));
});
test('cópia: texto que não é cifra é recusado', () => {
  for (const t of ['', 'https://exemplo.com', 'uma mensagem qualquer\ncopiada antes', 'G\nC\nD']) assert.equal(daCopia(t, M), null);
});
test('cópia: entra no app como música do Cifra Club, pronta para mudar o tom', () => {
  const m = paraOApp(daCopia(PAGINA, M));
  assert.equal(m.id, 'cc-banda--barco-azul'); assert.equal(m.tom, 'G'); assert.equal(m.cifraClub, true); assert.ok(!m.internet); assert.match(m.cifra, /\[G\]verso/);
});
test('só letra: guarda o endereço, sem dizer que veio do Cifra Club', () => {
  const m = paraOApp({ ...M, lyrics: 'uma letra', chordNoTabs: '', soLetra: true });
  assert.equal(m.internet, true); assert.equal(m.cifraClub, undefined); assert.equal(m.url, M.url);
});
test('cópia: "Copiar toda a cifra" do site: caracteres invisíveis, capotraste e ritmo', () => {
  const r = recortarCifra('Barco Azul\nBanda\n\nTom: Bb (com forma de G)\nCapotraste: 3ª casa\n[Ritmo Padrão]  70 bpm\n\n' + CIFRA.split('\n').map((l) => l && '\u200b' + l).join('\n') + '\n');
  assert.equal(r.tom, 'G'); assert.deepEqual(lerCifra(r.cifra), lerCifra(CIFRA));
});
test('cópia: tablaturas saem, com legenda e acordes delas', () => {
  const tab = ['E', 'B', 'G', 'D', 'A', 'E'].map((c) => c + '|-0---1--3-----------|').join('\n');
  const r = recortarCifra('Tom: G\n\n[Tab - Intro]\n\nParte 1 de 2\n      G\n' + tab + '\n\nParte 2 de 2\n\n' + tab + '\n\n' + CIFRA + '\n\n[Tab - Solo]\n\n   G   G/F\n' + tab);
  assert.equal(r.tom, 'G'); assert.deepEqual(lerCifra(r.cifra), lerCifra(CIFRA));
});
test('cópia: rótulo ao lado dos acordes e acordes entre parênteses', () => {
  const l = lerCifra(recortarCifra(CIFRA + '\n\nD7       G  (Passagem)\nmais um verso aqui\n\n( G  C )\n\n(refrão falado)\n   D\nfim').cifra);
  assert.deepEqual(l.find((x) => x.texto === 'mais um verso aqui').acordes.map((a) => a.nome), ['D7', 'G']);
  assert.ok(l.some((x) => !x.texto && x.acordes.map((a) => a.nome).join() === 'G,C')); assert.ok(l.some((x) => x.texto === '(refrão falado)'));
});
test('cópia: pontas da tablatura quebrada na tela estreita e grupo de passagem', () => {
  const pontas = ['E|', 'B|', 'G|(2x)', 'D|', 'A|', 'E|'].join('\n');
  assert.deepEqual(lerCifra(recortarCifra(CIFRA + '\n\n' + pontas + '\n\n(Passagem)\n').cifra), lerCifra(CIFRA));
  const l = lerCifra(recortarCifra(CIFRA + '\n\n(D/F# G  C/E) A9(11)\núltimo verso').cifra);
  assert.deepEqual(l.at(-1).acordes.map((a) => a.nome), ['D/F#', 'G', 'C/E', 'A9(11)']);
});
