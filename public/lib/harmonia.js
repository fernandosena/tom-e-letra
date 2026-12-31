// Deduz os acordes de uma música sem cifra pelo que foi ouvido em cada palavra, usando só
// os acordes do tom. É sugestão: com a banda acerta mais; só com a voz, a melodia permite
// mais de um acorde certo.
export const HARM = { troca: 5, raiz: 0.3, terca: 0.22, quinta: 0.25 };
const GRAUS = {
  maior: [[0, '', 0], [2, 'm', -1.5], [4, 'm', -2.5], [5, '', -0.3], [7, '', -0.3], [9, 'm', -0.8]],
  menor: [[0, 'm', 0], [3, '', -0.8], [5, 'm', -0.3], [7, '', -0.8], [8, '', -0.8], [10, '', -0.6]],
};

/** 120 passos de 10 cents → 12 notas, descontando a desafinação de quem canta. */
export function notas12(som, cents = 0) {
  const c = new Float64Array(12);
  for (let i = 0; i < 120; i++) c[((Math.round((i - cents / 10) / 10) % 12) + 12) % 12] += som[i];
  return c;
}
/**
 * cromas: notas ouvidas em cada palavra (ou null se nada foi ouvido nela).
 * Devolve, por palavra, { raiz, sufixo }.
 */
export function deduzirAcordes(cromas, tom) {
  const ac = GRAUS[tom.modo].map(([g, sufixo, gosto]) => {
    const raiz = (tom.tonica + g) % 12, p = new Float64Array(12).fill((1 - HARM.raiz - HARM.terca - HARM.quinta) / 9);
    p[raiz] = HARM.raiz; p[(raiz + (sufixo ? 3 : 4)) % 12] = HARM.terca; p[(raiz + 7) % 12] = HARM.quinta;
    return { raiz, sufixo, gosto, log: p.map(Math.log) };
  });
  let pontos = ac.map((a) => a.gosto);
  const volta = [];
  for (const c of cromas) {
    const melhor = pontos.indexOf(Math.max(...pontos)), de = [];
    pontos = ac.map((a, k) => {
      const troca = pontos[melhor] - HARM.troca + a.gosto > pontos[k];
      de.push(troca ? melhor : k);
      let v = troca ? pontos[melhor] - HARM.troca + a.gosto : pontos[k];
      if (c) for (let n = 0; n < 12; n++) v += c[n] * a.log[n];
      return v;
    });
    volta.push(de);
  }
  let k = pontos.indexOf(Math.max(...pontos));
  const saida = [];
  for (let i = cromas.length - 1; i >= 0; i--) { saida.unshift({ raiz: ac[k].raiz, sufixo: ac[k].sufixo }); k = volta[i][k]; }
  return saida;
}
