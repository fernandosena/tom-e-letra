import test from 'node:test';
import assert from 'node:assert/strict';
import { Reamostrador, notaAtual, TAXA } from '../public/lib/tom.js';
import { lerCifra, transpor, deduzirTom, nomeTom, lerTom, ehAcorde, perfilAcordes } from '../public/lib/cifra.js';
import { readFileSync } from 'node:fs';
import { Identificador, Seguidor, palavras, lerVoz } from '../public/lib/letra.js';
import iniciais from '../musicas-iniciais.mjs';

import { ouvir, rng } from './cenas.mjs';
test('ruído puro não gera tom confiante', () => {
  const r = ouvir({ tonica: 0, modo: 'maior', voz: 0, ruido: 0.2 });
  assert.ok(!r || r.confianca < 0.35, JSON.stringify(r));
});
test('reamostrador preserva a afinação de 48 kHz e 44,1 kHz', () => {
  for (const de of [48000, 44100]) {
    const rs = new Reamostrador(de), out = [];
    for (let b = 0; b < 80; b++) out.push(...rs.processar(Float32Array.from({ length: 128 * 4 }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 440 * (b * 512 + i) / de))));
    assert.ok(Math.abs(notaAtual(Float32Array.from(out)) - 69) < 0.05);
    assert.ok(Math.abs(out.length - 80 * 512 * 16000 / de) < 30);
  }
});
test('cifra: acorde em cima e entre colchetes dão o mesmo resultado', () => {
  const a = lerCifra('[Refrão]\nG       D/F#\nFoi na  cruz')[1], b = lerCifra('[G]Foi na  [D/F#]cruz')[0];
  assert.deepEqual(a, b);
});
test('cifra: transposição e escrita dos acordes', () => {
  assert.equal(transpor('D/F#', 2, false), 'E/G#');
  assert.equal(transpor('Bm7(b5)', 1, false), 'Cm7(b5)');
  assert.equal(transpor('G7M', 3, true), 'Bb7M');
  for (const x of ['C', 'F#m7', 'Bb7M', 'Csus4', 'A7(9)', 'G/B', 'E°', 'D7(4/9)', 'Am7(11)', 'C6/9']) assert.ok(ehAcorde(x), x);
  for (const x of ['Deus', 'Amor', 'Eu', 'Graça', 'Bem']) assert.ok(!ehAcorde(x), x);
});
test('tom deduzido dos acordes bate com o cadastrado', () => {
  for (const m of iniciais) assert.equal(nomeTom(deduzirTom(lerCifra(m.cifra))), m.tom, m.titulo);
});
const base = iniciais.map((m) => ({ id: m.id, palavras: lerCifra(m.cifra).flatMap((l) => (l.tipo === 'letra' ? palavras(l.texto) : [])) }));
test('identifica com palavras erradas e faltando', () => {
  const id = new Identificador(base);
  const r = id.identificar(palavras('foi na cruz com o dia eu vi meu passado castigo em jesus'));
  assert.ok(r.certeza); assert.equal(r.lista[0].id, 'dp-foi-na-cruz');
  assert.ok(!id.identificar(palavras('bom dia igreja vamos abrir a palavra de deus')).certeza);
});
test('acompanha do começo ao fim, com 25% de erros, sem se perder nos refrões', () => {
  const m = base[0], s = new Seguidor(m.palavras), r = rng(5); let ruins = 0; const ouv = [];
  m.palavras.forEach((p, i) => { ouv.push(r() < 0.25 ? 'xis' : p); s.ouvir(ouv, i * 0.8); if (Math.abs(s.posicao - i) > 6) ruins++; });
  assert.ok(ruins <= m.palavras.length * 0.05, 'fora do lugar em ' + ruins);
});
test('com a música conhecida, acha o tom de quem canta', () => {
  const l = lerCifra(iniciais[0].cifra), t = lerTom('G');
  const r = ouvir({ tonica: 9, modo: 'maior', banda: 0.2 }, { ...t, perfil: perfilAcordes(l) });
  assert.equal(nomeTom(r), 'A');
});

// Saídas reais do Vosk para voz sintética cantando (1,5x mais lenta que a fala), gravadas uma vez.
for (const [arq, id, tempos, minimo] of [['solo', 0, 't0', 95], ['banda-6', 0, 't0', 95], ['banda0', 0, 't0', 90], ['n_solo', 3, 't1', 95], ['n_banda-6', 3, 't1', 70]]) test('gravação do reconhecedor: ' + arq, () => {
  const ler = (n) => JSON.parse(readFileSync(new URL(`gravacoes/${n}.json`, import.meta.url)));
  const ev = ler(arq), T = ler(tempos), idf = new Identificador(base);
  const linhaDe = lerCifra(iniciais[id].cifra).filter((l) => l.tipo === 'letra').flatMap((l, i) => palavras(l.texto).map(() => i));
  let fixas = [], parcial = [], s = null, k = 0, ok = 0, tot = 0;
  for (let t = 0.2; t <= T.dur; t += 0.2) {
    for (; k < ev.length && ev[k][0] <= t + 0.01; k++) {
      if (ev[k][1] === 'p') parcial = lerVoz(ev[k][2]); else { fixas = [...fixas, ...lerVoz(ev[k][2])].slice(-40); parcial = []; }
      const o = [...fixas, ...parcial];
      if (s) { s.ouvir(o, t); continue; }
      const r = idf.identificar(o);
      if (r.certeza) { assert.equal(r.lista[0].id, iniciais[id].id); s = new Seguidor(base[id].palavras, r.lista[0].posicao, t); }
    }
    if (s) { s.avancar(t); tot++; if (Math.abs(linhaDe[s.posicao] - (T.ini.filter((a) => a <= t).length - 1)) <= 1) ok++; }
  }
  assert.ok(s, 'não identificou'); assert.ok(100 * ok / tot >= minimo, `linha certa em ${Math.round(100 * ok / tot)}%`);
});
