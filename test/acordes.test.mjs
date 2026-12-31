import test from 'node:test';
import assert from 'node:assert/strict';
import { lerAcorde, montar, banda, campoHarmonico, AFINACAO, hz } from '../public/lib/acordes.js';
import { lerCifra, silabas, silabaEm, lerTom, transpor, usaBemol, tonicaPara } from '../public/lib/cifra.js';
import { VigiaTom, Confirmador } from '../public/lib/vigia.js';
import iniciais from './musicas-exemplo.mjs';
const NOTAS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SUF = ['', 'm', '7', 'm7', '7M', '°', '°7', 'm7(b5)', 'sus4', 'sus2', '6', 'm6', '9', 'add9', 'aug', '7sus4', 'm7M', 'm9'];
const todos = NOTAS.flatMap((n) => SUF.map((s) => n + s));
test('toda forma toca só notas do acorde, inclui tônica e terça e cabe na mão', () => {
  for (const nome of todos) for (const inst of ['violao', 'guitarra', 'teclado', 'baixo']) for (const junto of [false, true]) {
    const a = lerAcorde(nome), m = montar(nome, inst, junto), onde = `${nome} ${inst} ${junto}`;
    const pcs = new Set(m.notas.map((n) => n % 12));
    for (const p of pcs) assert.ok(a.notas.includes(p), onde + ' nota estranha');
    if (inst !== 'baixo' && !junto) assert.ok(pcs.has(a.raiz) && pcs.has(a.notas[1]), onde + ' incompleto');
    if (m.casas) {
      const pr = m.casas.filter((c) => c > 0);
      assert.ok(!pr.length || Math.max(...pr) - Math.min(...pr) <= 4, onde + ' abertura ' + m.casas);
      assert.ok(m.casas.every((c) => c === null || (c >= 0 && c <= 16)), onde + m.casas);
      assert.deepEqual(m.notas, m.casas.flatMap((c, i) => (c === null ? [] : [AFINACAO[inst][i] + c])));
    }
  }
});
test('em banda ninguém invade a faixa do outro', () => {
  let topo = {};
  for (const nome of [...todos, 'D/F#', 'G/B', 'C/E']) {
    const b = banda(lerAcorde(nome)), o = [b.baixo, b.violao, b.guitarra, b.teclado];
    for (let i = 1; i < 4; i++) assert.ok(Math.min(...o[i].notas) > Math.max(...o[i - 1].notas), nome + ' ' + i);
    ['baixo', 'violao', 'guitarra', 'teclado'].forEach((k) => { topo[k] ??= [999, 0]; topo[k] = [Math.min(topo[k][0], ...b[k].notas), Math.max(topo[k][1], ...b[k].notas)]; });
  }
  console.log('  faixas (Hz):', Object.entries(topo).map(([k, v]) => `${k} ${v.map((n) => Math.round(hz(n))).join('-')}`).join(', '));
});
test('formas conhecidas', () => {
  assert.deepEqual(montar('G', 'violao', false).casas, [3, 2, 0, 0, 0, 3]);
  assert.deepEqual(montar('F', 'violao', false).casas, [1, 3, 3, 2, 1, 1]);
  assert.deepEqual(montar('Bm', 'guitarra', false).casas, [null, 2, 4, 4, 3, 2]);
  assert.equal(montar('D/F#', 'baixo', true).notas[0] % 12, 6);
});
test('campo harmônico', () => {
  assert.deepEqual(campoHarmonico(lerTom('G')).map((c) => c.nome), ['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#°']);
  assert.deepEqual(campoHarmonico(lerTom('F')).map((c) => c.nome), ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm', 'E°']);
  assert.deepEqual(campoHarmonico(lerTom('Em')).map((c) => c.nome), ['Em', 'F#°', 'G', 'Am', 'B7', 'C', 'D']);
});
const divide = (p) => silabas(p).map((s, i, l) => p.slice(s, l[i + 1])).join('-');
test('sílabas', () => {
  for (const w of ['per-di-do', 'va-guei', 'Sal-va-dor', 'cas-ti-ga-do', 'san-gue', 'a-bri', 'a-le-gro', 'cruz', 'co-ra-ção', 'ci-ran-di-nha', 'so-zi-nho', 'glo-ri-o-so', 'gló-ria', 'quão', 'tri-ú-no', 'di-a', 'o-lhos', 'ai-nda'.replace('ai-nda', 'a-in-da'), 'Je-sus', 'que-brou']) assert.equal(divide(w.replaceAll('-', '')), w);
});
test('acorde colado fora da coluna encosta na sílaba', () => {
  const [l] = lerCifra('       G            C\nOh quão cego andei e perdido');
  assert.deepEqual(l.acordes.map((a) => l.texto.slice(...silabaEm(l.texto, a.pos))), ['ce', 'per']);
});
test('nos hinos, todo acorde começa numa sílaba', () => {
  for (const m of iniciais) for (const l of lerCifra(m.cifra)) for (const a of l.acordes) assert.equal(silabaEm(l.texto, a.pos)?.[0], a.pos, `${m.titulo}: ${l.texto} [${a.nome}@${a.pos}]`);
});
const est = (altura, confianca = 0.98, modo = 'maior') => ({ tonica: Math.round(altura) % 12, altura, modo, confianca, cantado: 30 });
test('confirmador: só aceita certeza alta e contínua', () => {
  const c = new Confirmador(); let t = 0, r = null;
  for (const e of [est(9), est(9), est(4), est(4), est(4, 0.9), est(9), est(9), est(9), est(9)]) assert.equal(r = c.ouvir(e, t += 0.5), null);
  assert.equal(c.ouvir(est(9), t += 0.5).tonica, 9);
  assert.equal(new Confirmador().ouvir({ ...est(9), cantado: 2 }, 0), null);
});
test('vigia: adota uma vez, ignora desafinação lenta e avisa só no salto', () => {
  const v = new VigiaTom(), ev = []; let t = 0;
  const ouvir = (alt, s, conf) => { for (let i = 0; i < s * 2; i++, t += 0.5) { const r = v.ouvir(est(alt, conf), t); if (r) ev.push(r + Math.round(alt) % 12); } };
  ouvir(9, 5); for (let a = 9; a > 8.1; a -= 0.02) ouvir(a, 0.5); ouvir(8.1, 20); ouvir(3, 20, 0.6); ouvir(4, 1);
  assert.deepEqual(ev.splice(0), ['adotar9']);
  ouvir(10, 8); v.recusar(); ouvir(10, 20); assert.deepEqual(ev.splice(0), ['avisar10']);
  ouvir(0, 6); assert.equal(v.aceitar(), 0); ouvir(0, 10); assert.deepEqual(ev, ['avisar0']);
});
test('tom escolhido por quem canta: no outro modo, vale o relativo', () => {
  const t = (s) => lerTom(s), em = (a, b) => tonicaPara(t(a), t(b));
  assert.equal(em('A', 'G'), t('A').tonica); assert.equal(em('Bm', 'Em'), t('B').tonica);
  assert.equal(em('G', 'Am'), t('E').tonica); assert.equal(em('Em', 'C'), t('G').tonica);
});
