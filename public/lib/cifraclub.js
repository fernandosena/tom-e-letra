// Endereços do Cifra Club: a página real deles é aberta como num navegador.
// A leitura de letra e cifra para dentro do app fica em services/scraper/.
const SITE = 'https://www.cifraclub.com.br/';

/** O site numera os tons a partir do Lá: A=0, Bb=1 … Ab=11. */
export const numeroTom = (tonica) => (tonica + 3) % 12;

const pedaco = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' e ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const semParenteses = (s) => (s || '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * { pagina, busca, tom }: a página provável da música (null se não der para adivinhar) e a busca do
 * site, para quando ela não existir. Nas músicas em domínio público o autor não é o artista de lá.
 */
export function enderecos(m, tonica = null) {
  const titulo = semParenteses(m.titulo), artista = m.dominioPublico ? '' : semParenteses(m.artista);
  const tom = tonica === null ? null : numeroTom(tonica), a = pedaco(artista), t = pedaco(titulo);
  return {
    pagina: m.url ? m.url + (tom === null ? '' : '?keyShape=' + tom) : a && t ? `${SITE}${a}/${t}/${tom === null ? '' : '?keyShape=' + tom}` : null,
    busca: `${SITE}?q=${encodeURIComponent([titulo, artista].filter(Boolean).join(' '))}`,
    tom,
  };
}
