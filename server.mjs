// Plataforma: serve o app e guarda as músicas enviadas pelos usuários.
import http from 'node:http';
import https from 'node:https';
import { readFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { lerCifra, lerTom } from './public/lib/cifra.js';
import { palavras } from './public/lib/letra.js';
import { criarCifraClub, normalizeSongUrl } from './services/scraper/cifraclub.js';
import { abrirCacheSqlite } from './services/scraper/cache-sqlite.js';
import { descobrirPeloCanto, acharNoCifraClub } from './services/scraper/descobrir.js';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(RAIZ, 'public');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };

/** cifraClub: o serviço de raspagem; sem ele as rotas /api/cifraclub não existem. */
export function criarServidor(arquivoBanco, cifraClub = null) {
  const db = new DatabaseSync(arquivoBanco);
  db.exec(`CREATE TABLE IF NOT EXISTS musicas (
    id TEXT PRIMARY KEY, titulo TEXT NOT NULL, artista TEXT NOT NULL, tom TEXT NOT NULL,
    cifra TEXT NOT NULL, dono TEXT, criada INTEGER NOT NULL)`);
  db.exec('DELETE FROM musicas WHERE dono IS NULL'); // músicas iniciais de versões antigas

  const envios = new Map(); // ip → horários, para conter abuso
  const erro = (cod, msg) => Object.assign(new Error(msg), { cod });
  const donoDe = (req) => {
    const t = req.headers['x-dono'];
    return typeof t === 'string' && t.length >= 20 ? createHash('sha256').update(t).digest('hex') : null;
  };
  const publico = (m, dono) => ({ id: m.id, titulo: m.titulo, artista: m.artista, tom: m.tom, cifra: m.cifra, minha: !!dono && m.dono === dono });

  async function corpo(req) {
    let n = 0; const p = [];
    for await (const c of req) { n += c.length; if (n > 64 * 1024) throw erro(413, 'A cifra é grande demais.'); p.push(c); }
    try { return JSON.parse(Buffer.concat(p).toString('utf8')) ?? {}; } catch { throw erro(400, 'Pedido inválido.'); }
  }
  function validar(b) {
    const campo = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const m = { titulo: campo(b.titulo, 120), artista: campo(b.artista, 120), tom: campo(b.tom, 4), cifra: typeof b.cifra === 'string' ? b.cifra.trimEnd() : '' };
    if (!m.titulo) throw erro(400, 'Informe o nome da música.');
    if (m.tom && !lerTom(m.tom)) throw erro(400, 'Tom inválido. Use, por exemplo, G, Bb ou F#m.');
    if (lerCifra(m.cifra).flatMap((l) => (l.tipo === 'letra' ? palavras(l.texto) : [])).length < 8) throw erro(400, 'Cole a letra completa: o app reconhece a música por ela.');
    if (b.tenhoDireito !== true) throw erro(400, 'Confirme que você tem o direito de publicar esta música.');
    return m;
  }

  async function api(req, url) {
    const dono = donoDe(req), id = decodeURIComponent(url.pathname.slice('/api/musicas'.length + 1));
    if (req.method === 'GET' && !id) return [200, db.prepare('SELECT * FROM musicas ORDER BY titulo').all().map((m) => publico(m, dono))];
    if (!['POST', 'PUT', 'DELETE'].includes(req.method)) throw erro(405, 'Método não permitido.');
    if (!dono) throw erro(401, 'Aparelho não identificado.');
    const ip = req.socket.remoteAddress, agora = Date.now();
    const rec = (envios.get(ip) || []).filter((t) => agora - t < 3600e3);
    if (rec.length >= 60) throw erro(429, 'Muitos envios. Tente de novo mais tarde.');
    envios.set(ip, [...rec, agora]);
    if (req.method === 'POST' && !id) {
      const m = validar(await corpo(req)), novo = randomUUID();
      db.prepare('INSERT INTO musicas VALUES (?,?,?,?,?,?,?)').run(novo, m.titulo, m.artista, m.tom, m.cifra, dono, agora);
      return [201, publico({ ...m, id: novo, dono }, dono)];
    }
    const atual = db.prepare('SELECT * FROM musicas WHERE id=?').get(id);
    if (!atual) throw erro(404, 'Música não encontrada.');
    if (atual.dono !== dono) throw erro(403, 'Só quem enviou pode alterar esta música.');
    if (req.method === 'DELETE') { db.prepare('DELETE FROM musicas WHERE id=?').run(id); return [200, { ok: true }]; }
    const m = validar(await corpo(req));
    db.prepare('UPDATE musicas SET titulo=?, artista=?, tom=?, cifra=? WHERE id=?').run(m.titulo, m.artista, m.tom, m.cifra, id);
    return [200, publico({ ...m, id, dono }, dono)];
  }

  async function apiCifraClub(req, url) {
    if (!cifraClub) throw erro(404, 'Não encontrado.');
    if (req.method !== 'GET') throw erro(405, 'Método não permitido.');
    const rota = url.pathname.slice('/api/cifraclub/'.length);
    if (rota === 'busca') {
      const q = (url.searchParams.get('q') || '').trim();
      if (q.length < 2 || q.length > 120) throw erro(400, 'Digite o nome da música.');
      try { return await cifraClub.searchSongs(q); }
      catch (e) { console.warn('[scraper] ' + e.message); throw erro(502, 'Não foi possível buscar no Cifra Club. Tente novamente.'); }
    }
    if (rota === 'descobrir') {
      const texto = (url.searchParams.get('texto') || '').trim().slice(0, 600);
      try { return await descobrirPeloCanto(cifraClub, texto); }
      catch (e) { console.warn('[scraper] ' + e.message); throw erro(502, 'Não foi possível buscar no Cifra Club. Tente novamente.'); }
    }
    if (rota === 'pagina') {
      const [title, artist] = ['title', 'artist'].map((k) => (url.searchParams.get(k) || '').slice(0, 120));
      let achada; try { achada = await acharNoCifraClub(cifraClub, { title, artist }); } catch (e) { console.warn('[scraper] ' + e.message); throw erro(502, 'Não foi possível buscar no Cifra Club. Tente novamente.'); }
      if (!achada) throw erro(404, 'Esta música não está no Cifra Club.');
      return achada;
    }
    if (rota === 'musica') {
      let endereco; try { endereco = normalizeSongUrl(url.searchParams.get('url')); } catch { throw erro(400, 'Endereço de música inválido.'); }
      try { return await cifraClub.getSong(endereco); }
      catch (e) { console.warn('[scraper] ' + e.message); throw erro(502, 'Não foi possível carregar a música. Tente novamente.'); }
    }
    throw erro(404, 'Não encontrado.');
  }

  async function tratar(req, res) {
    try {
      const url = new URL(req.url, 'http://x');
      if (req.headers.origin === 'https://localhost') { // endereço interno do aplicativo Android
        res.setHeader('access-control-allow-origin', 'https://localhost');
        res.setHeader('access-control-allow-headers', 'x-dono, content-type');
        res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE');
        if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
      }
      if (url.pathname === '/api/musicas' || url.pathname.startsWith('/api/musicas/')) {
        const [cod, dados] = await api(req, url);
        res.writeHead(cod, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(JSON.stringify(dados));
      }
      if (url.pathname.startsWith('/api/cifraclub/')) {
        const dados = await apiCifraClub(req, url);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(JSON.stringify(dados));
      }
      const arq = path.join(PUB, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
      if (!arq.startsWith(PUB + path.sep) || !(await stat(arq).catch(() => null))?.isFile()) throw erro(404, 'Não encontrado.');
      const dados = await readFile(arq);
      res.writeHead(200, {
        'content-type': TIPOS[path.extname(arq)] || 'application/octet-stream', 'content-length': dados.length,
        'cache-control': arq.includes(`${path.sep}vendor${path.sep}`) ? 'max-age=31536000' : 'no-cache',
        'x-content-type-options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : dados);
    } catch (e) {
      const cod = e.cod || (e instanceof URIError ? 400 : 500);
      if (cod === 500) console.error(e);
      if (res.headersSent) return res.destroy();
      res.writeHead(cod, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ erro: cod === 500 ? 'Erro interno.' : e.message }));
    }
  }
  return { tratar, fechar: () => db.close() };
}

async function certificado(ips) {
  const dir = path.join(RAIZ, 'certs'), chave = path.join(dir, 'chave.pem'), cert = path.join(dir, 'cert.pem');
  if (!existsSync(cert)) {
    await mkdir(dir, { recursive: true });
    const args = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '800', '-keyout', chave, '-out', cert, '-subj', '/CN=Tom e Letra', '-addext', `subjectAltName=DNS:localhost,${ips.map((i) => 'IP:' + i).join(',')}`];
    const opcoes = ['C:/Program Files/Git/usr/bin/openssl.exe', 'C:/Program Files/Git/mingw64/bin/openssl.exe', 'openssl'];
    const ok = opcoes.some((o) => { try { execFileSync(o, args, { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } }); return true; } catch { return false; } });
    if (!ok) throw new Error('Não encontrei o openssl para criar o certificado (ele vem com o Git para Windows).');
  }
  return { key: await readFile(chave), cert: await readFile(cert) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await mkdir(path.join(RAIZ, 'dados'), { recursive: true });
  // A raspagem é só para estudo neste computador: fica desligada quando o app está hospedado na internet.
  const cifraClub = process.env.HOSPEDADO ? null : criarCifraClub({ cache: abrirCacheSqlite(path.join(RAIZ, 'dados', 'cifraclub.db')) });
  const { tratar } = criarServidor(path.join(RAIZ, 'dados', 'musicas.db'), cifraClub);
  const porta = Number(process.env.PORT) || 3000;
  if (process.env.HOSPEDADO) {
    http.createServer(tratar).listen(porta, () => console.log('No ar na porta ' + porta)); // HTTPS fica com a hospedagem
  } else {
    http.createServer(tratar).listen(porta, '127.0.0.1', () => console.log(`Neste computador: http://localhost:${porta}`));
    if (process.argv.includes('--celular')) {
      const ips = Object.values(networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
      https.createServer(await certificado(ips), tratar).listen(3443, '0.0.0.0', () => ips.forEach((i) => console.log(`No celular (mesmo Wi-Fi): https://${i}:3443`)));
    }
  }
}
