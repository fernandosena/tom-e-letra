// Uso educacional/teste — não destinado a produção
// Do canto transcrito à cifra: 1) descobre o nome da música pela letra; 2) procura esse nome no
// Cifra Club; 3) confere a letra da página com o que foi cantado.
import { palavras, comparar, fraca, semelhanca } from '../../public/lib/letra.js';

/**
 * Pedaços do canto para pesquisar. A busca exige todas as palavras, então uma mal ouvida zera o
 * resultado: por isso pedaços separados (8 palavras identificam melhor; 5 escapam mais dos erros).
 */
export function pedacos(texto, limite = 8) {
  const p = palavras(texto), saida = [];
  if (p.length < 8) return p.length >= 3 && p.some((x) => !fraca(x)) ? [p.join(' ')] : [];
  for (const [n, inicio] of [[8, 0], [5, 2], [8, 4]]) {
    const grupo = [];
    for (let i = inicio; i + n <= p.length; i += n) {
      const g = p.slice(i, i + n), fortes = new Set(g.filter((x) => !fraca(x))).size;
      if (fortes >= 2) grupo.push({ q: g.join(' '), fortes });
    }
    saida.push(...grupo.sort((a, b) => b.fortes - a.fortes).slice(0, n === 5 ? 4 : 3).map((x) => x.q));
  }
  return [...new Set(saida)].slice(0, limite);
}

export const simples = (s) => palavras(s.replace(/\([^)]*\)/g, '')).join(' ');
export const parecido = (a, b) => a === b || semelhanca(a, b) > 0 || a.startsWith(b + ' ') || b.startsWith(a + ' ');

/** A página da música no Cifra Club: de preferência do mesmo artista; senão, outra gravação. */
export async function acharNoCifraClub(cifraClub, { title, artist }) {
  const titulo = simples(title), artista = simples(artist);
  const hino = artista === 'harpa crista' && / (\d{1,3})$/.exec(titulo)?.[1]; // o número identifica melhor que o título
  if (hino) {
    const m = (await cifraClub.searchSongs(`harpa crista ${hino}`)).find((x) => simples(x.artist) === artista && simples(x.title).endsWith(' ' + hino));
    if (m) return m;
  }
  for (const q of [`${titulo} ${artista}`, titulo]) {
    const l = (await cifraClub.searchSongs(q)).filter((m) => parecido(simples(m.title), titulo));
    if (l.length) return l.find((m) => parecido(simples(m.artist), artista)) || l[0];
  }
  return null;
}

/**
 * { certa, provavel, sugestoes }: certa e provavel são músicas completas com { pontos, posicao };
 * certa tem prova suficiente na letra, provavel precisa de um segundo trecho ou de quem canta.
 */
export async function descobrirPeloCanto(cifraClub, texto, { conferencias = 3 } = {}) {
  const ouvidas = palavras(texto), n = Math.min(30, ouvidas.length), votos = new Map();
  let provavel = null, feitas = 0;
  const ordem = () => [...votos.values()].sort((a, b) => b.votos - a.votos);
  const conferir = async (v) => {
    v.conferida = true; feitas++;
    let s;
    try {
      const pagina = await acharNoCifraClub(cifraClub, v.musica); if (!pagina) return null;
      v.musica = pagina; s = await cifraClub.getSong(pagina.url, pagina, ouvidas); if (!s) return null;
    } catch (e) { console.warn('[scraper] ' + e.message); return null; }
    const c = comparar(ouvidas, palavras(s.lyrics)), achada = { ...s, pontos: c.pontos, posicao: c.posicao };
    if (c.fortes >= 5 && c.pontos >= 5 && c.certas >= 0.4 * n) return achada;
    if (c.fortes >= 3 && c.pontos >= 3 && c.certas >= 0.25 * n && c.pontos > (provavel?.pontos || 0)) provavel = achada;
    return null;
  };
  const resposta = (certa) => ({ certa, provavel, sugestoes: ordem().slice(0, 3).map((v) => v.musica) });
  for (const q of pedacos(texto)) {
    const { total, nomes } = await cifraClub.findNamesByLyrics(q), vistos = new Set();
    for (const [i, m] of nomes.entries()) {
      const chave = simples(m.title); if (!chave || vistos.has(chave)) continue; // regravações contam um voto só
      vistos.add(chave);
      const v = votos.get(chave) || { chave, musica: m, votos: 0 };
      v.votos += (q.split(' ').length / 8) * (total > 500 ? 0.4 : 1) / (1 + i); votos.set(chave, v);
    }
    const um = ordem()[0];
    if (um && !um.conferida && um.votos >= 0.9 && feitas < conferencias) { const certa = await conferir(um); if (certa) return resposta(certa); }
  }
  for (const v of ordem()) {
    if (feitas >= conferencias) break;
    if (!v.conferida) { const certa = await conferir(v); if (certa) return resposta(certa); }
  }
  return resposta(null);
}
