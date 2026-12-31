import test from 'node:test';
import assert from 'node:assert/strict';
import { ouvir, MELODIAS } from './cenas.mjs';
import { nomeTom } from '../public/lib/cifra.js';
export function avaliar(nome, op) {
  test('tom: ' + nome, () => {
    let certos = 0, n = 0, conf = 0; const erros = [];
    for (const modo of ['maior', 'menor']) for (const melodia of Object.keys(MELODIAS[modo])) for (const t of [1, 4, 5, 7, 10]) {
      const r = ouvir({ tonica: t, modo, melodia, ...op }); n++;
      conf += r.confianca / 25;
      if (r.tonica === t && r.modo === modo) certos++; else erros.push(`${melodia} ${nomeTom({ tonica: t, modo })}→${nomeTom(r)}`);
    }
    console.log(`  ${nome}: ${certos}/${n}, confiança média ${conf.toFixed(2)} ${erros.join(' ')}`);
    assert.ok(certos >= 23, erros.join(' '));
  });
}
