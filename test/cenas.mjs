// Cenas sintéticas: melodias reais (domínio público) cantadas com vibrato, com ou sem banda.
import { DetectorTom, TAXA } from '../public/lib/tom.js';
export function rng(s) { return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32; }
const ESC = { maior: [0, 2, 4, 5, 7, 9, 11], menor: [0, 2, 3, 5, 7, 8, 10] };
// [semitons a partir da tônica, tempos]
export const MELODIAS = {
  maior: {
    noiteFeliz: [[7,1.5],[9,.5],[7,1],[4,3],[7,1.5],[9,.5],[7,1],[4,3],[14,2],[14,1],[11,3],[12,2],[12,1],[7,3],[9,2],[9,1],[12,1.5],[11,.5],[9,1],[7,1.5],[9,.5],[7,1],[4,3]],
    santo: [[0,1],[0,1],[4,1],[4,1],[7,2],[7,2],[9,2],[9,1],[9,1],[7,2],[4,2],[7,1.5],[7,.5],[7,1],[7,1],[12,2],[11,1],[7,1],[2,1],[7,1],[9,1.5],[7,.5],[7,4]],
    gracaSublime: [[-5,1],[0,2],[4,.5],[0,.5],[4,2],[2,1],[0,2],[-3,1],[-5,2],[-5,1],[0,2],[4,.5],[0,.5],[4,2],[2,1],[7,5]],
  },
  menor: {
    emanuel: [[0,1],[3,1],[7,1],[7,1],[7,1],[5,1],[8,1],[7,1],[5,1],[3,3],[5,1],[7,1],[3,1],[0,1],[3,1],[5,1],[2,1],[0,1],[-2,1],[0,3]],
    godRest: [[0,1],[0,1],[7,1],[7,1],[5,1],[3,1],[2,1],[0,1],[-2,1],[0,1],[2,1],[3,1],[5,1],[7,3],[0,1],[0,1],[7,1],[7,1],[5,1],[3,1],[2,1],[0,1],[-2,1],[0,1],[2,1],[3,1],[5,1],[7,3]],
  },
};
export function cena({ tonica, modo, melodia, cents = 0, voz = 0.2, banda = 0, bateria = 0, ruido = 0, seg = 16, semente = 7 }) {
  const r = rng(semente), x = new Float32Array(seg * TAXA), e = ESC[modo];
  const freq = (m) => 440 * 2 ** ((m + cents / 100 - 69) / 12);
  const nota = (ini, dur, f, g, vib) => {
    let fase = 0; ini = Math.round(ini); dur = Math.round(dur);
    const fim = Math.min(dur, x.length - ini);
    for (let i = 0; i < fim; i++) {
      fase += 2 * Math.PI * f * (1 + vib * Math.sin(2 * Math.PI * 5.5 * i / TAXA)) / TAXA;
      let s = 0; for (let h = 1; h <= 6; h++) s += Math.sin(h * fase) / h;
      x[ini + i] += g * Math.min(1, i / 600, (dur - i) / 600) * s;
    }
  };
  const mel = Object.values(MELODIAS[modo]), m = melodia ? MELODIAS[modo][melodia] : mel[semente % mel.length];
  if (voz) for (let p = 0, k = 0; p < x.length; k = (k + 1) % m.length) {
    const d = m[k][1] * 0.45 * TAXA; nota(p, d, freq((tonica > 5 ? 48 : 60) + tonica + m[k][0]) * (1 + (r() - .5) * 0.012), voz, 0.012); p += d;
  }
  if (banda) for (let c = 0; c < seg / 2; c++) { // I-IV-V-I; no menor, V maior (menor harmônica)
    const g = [0, 3, 4, 0][c % 4], tr = [0, 2, 4].map((k) => tonica + e[(g + k) % 7] + (g + k >= 7 ? 12 : 0));
    if (modo === 'menor' && g === 4) tr[1]++;
    for (const n of tr) nota(c * 2 * TAXA, 2 * TAXA, freq(48 + n), banda / 3, 0);
    nota(c * 2 * TAXA, 2 * TAXA, freq(36 + tr[0]), banda / 2, 0);
  }
  for (let i = 0; i < x.length; i++) {
    if (bateria) x[i] += bateria * (r() * 2 - 1) * Math.exp(-(i % (TAXA / 2)) / 900);
    if (ruido) x[i] += ruido * (r() * 2 - 1);
  }
  return x;
}
export function ouvir(op, musica) { const d = new DetectorTom(); d.processar(cena(op)); return d.estimar(musica); }
