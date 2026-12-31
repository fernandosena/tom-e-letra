// Uso educacional/teste — não destinado a produção
// Cache do servidor, em SQLite. No celular quem guarda é o navegador (ver celular.js).
import { DatabaseSync } from 'node:sqlite';

export function abrirCacheSqlite(arquivo) {
  const db = new DatabaseSync(arquivo);
  db.exec('CREATE TABLE IF NOT EXISTS paginas (url TEXT PRIMARY KEY, corpo TEXT NOT NULL, quando INTEGER NOT NULL)');
  const ler = db.prepare('SELECT corpo, quando FROM paginas WHERE url=?'), guardar = db.prepare('INSERT OR REPLACE INTO paginas VALUES (?,?,?)');
  return { ler: (url) => ler.get(url), guardar: (url, corpo, quando) => { guardar.run(url, corpo, quando); }, fechar: () => db.close() };
}
