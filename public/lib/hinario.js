// Os hinos da Harpa Cristã que já vêm no aplicativo, com cifra (public/harpa-cifras.json, feito por `npm run hinos`).
// Fonte: Cifra Club; o endereço de cada página vai junto, para o crédito e o link.
import { palavras, comparar, fraca } from './letra.js';
import { idDaPagina } from './raspagem.js';

const montar = (n, h) => ({ id: idDaPagina(h.url), titulo: h.titulo, artista: 'Harpa Cristã', tom: h.tom, cifra: h.cifra, url: h.url, cifraClub: true, hino: Number(n), ...(h.internet && { internet: true }) });

/** dados: { número: { titulo, tom, cifra, url, internet? } } */
export function criarHinario(dados) {
  const porUrl = new Map(Object.entries(dados).map(([n, h]) => [h.url, n]));
  let letras = null; // só é montado quando alguém canta
  return {
    /** Pelo número do hino ou pelo endereço da página; null se não veio no aplicativo. */
    pronto({ hino, url }) { const n = dados[hino] ? hino : porUrl.get(url); return n ? montar(n, dados[n]) : null; },
    /** Palavras cantadas → { musica, posicao } quando a letra prova que é um hino; senão null. */
    cantado(ouvidas) {
      letras ||= Object.entries(dados).map(([n, h]) => { const p = palavras(h.cifra.replace(/\[[^\]\n]*\]/g, '')); return { n, p, tem: new Set(p) }; });
      const fim = ouvidas.slice(-30), pistas = [...new Set(fim)].filter((x) => !fraca(x));
      // comparar é caro: só com os hinos que têm mais palavras em comum
      const perto = letras.map((l) => ({ l, comuns: pistas.filter((x) => l.tem.has(x)).length })).filter((x) => x.comuns >= 3).sort((a, b) => b.comuns - a.comuns).slice(0, 12);
      const um = perto.map(({ l }) => ({ n: l.n, ...comparar(fim, l.p) })).sort((a, b) => b.pontos - a.pontos)[0];
      return um && um.fortes >= 5 && um.pontos >= 5 && um.certas >= 0.4 * fim.length ? { musica: montar(um.n, dados[um.n]), posicao: um.posicao } : null;
    },
  };
}
let carregado = null;
/** Sem o arquivo, o hinário fica vazio e o app busca cada hino como qualquer outra música. */
export const hinario = () => (carregado ||= fetch('harpa-cifras.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then(criarHinario));
