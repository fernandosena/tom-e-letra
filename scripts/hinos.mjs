// Uso educacional/teste — não destinado a produção
// Junta as cifras da Harpa Cristã em public/harpa-cifras.json, que vai dentro do aplicativo: o hino abre na hora,
// sem internet. Respeita o robots.txt e 1 requisição a cada 2 s, e para se o site recusar. O que já foi baixado
// fica em dados/cifraclub.db: rodar de novo continua de onde parou.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HINOS } from '../public/lib/harpa.js';
import { paraOApp } from '../public/lib/raspagem.js';
import { criarCifraClub } from '../services/scraper/cifraclub.js';
import { abrirCacheSqlite } from '../services/scraper/cache-sqlite.js';
import { simples } from '../services/scraper/descobrir.js';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), saida = path.join(raiz, 'public', 'harpa-cifras.json');
const cc = criarCifraClub({ cache: abrirCacheSqlite(path.join(raiz, 'dados', 'cifraclub.db')) });
const paginas = new Map(), prontos = {}, faltam = [];
const anotar = (l) => { for (const m of l) { const n = simples(m.artist) === 'harpa crista' && Number(/ (\d{1,3})$/.exec(simples(m.title))?.[1]); if (n && !paginas.has(n)) paginas.set(n, m); } };
const gravar = () => writeFileSync(saida, JSON.stringify(prontos));
const recusou = (e) => /HTTP (401|403|429)|robots\.txt/.test(e.message);

try {
  for (const [n, titulo] of HINOS) {
    try {
      // uma busca traz vários hinos: só procura os que ainda não apareceram
      if (!paginas.has(n)) anotar(await cc.searchSongs(`harpa crista ${n}`));
      if (!paginas.has(n)) anotar(await cc.searchSongs(`${simples(titulo)} harpa crista`));
      const p = paginas.get(n); if (!p) { faltam.push([n, 'não está no site']); continue; }
      const { titulo: t, tom, cifra, url, internet } = paraOApp(await cc.getSong(p.url));
      prontos[n] = { titulo: t, tom, cifra, url, ...(internet && { internet }) };
    } catch (e) { if (recusou(e)) throw e; faltam.push([n, e.message]); }
    if (n % 20 === 0) { gravar(); console.log(`${n}: ${Object.keys(prontos).length} prontos, ${faltam.length} faltando`); }
  }
} catch (e) { console.error('O site recusou; parei aqui. ' + e.message); process.exitCode = 1; }
gravar(); cc.fechar();
console.log(`${Object.keys(prontos).length} hinos prontos, ${Object.values(prontos).filter((h) => h.internet).length} só com a letra. Faltam ${faltam.length}:`);
for (const f of faltam) console.log(' ', ...f);
