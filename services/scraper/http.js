// Uso educacional/teste — não destinado a produção
// Acesso educado à rede: robots.txt, 1 requisição a cada 2 s, cache, novas tentativas e tempo limite.

export const USER_AGENT = 'TomELetra/1.0 (projeto educacional; uso não comercial)';
// Cabeçalhos HTTP viajam em latin1: o "ã" é aceito pelo fetch sem precisar de escape.
const DIA = 86400e3;
const ESPERAS = [1000, 2000, 4000];

/** Regras do grupo que vale para nós: o do nosso nome, se houver, senão o "*". */
export function lerRobots(texto, agente = 'tomeletra') {
  const grupos = []; let atual = null, emRegras = true;
  for (const bruta of texto.split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*)$/i.exec(bruta.replace(/#.*/, ''));
    if (!m) continue;
    const campo = m[1].toLowerCase(), valor = m[2].trim();
    if (campo === 'user-agent') {
      if (emRegras) { grupos.push(atual = { agentes: [], regras: [] }); emRegras = false; }
      atual.agentes.push(valor.toLowerCase());
    } else if (campo === 'allow' || campo === 'disallow') {
      emRegras = true;
      if (atual && valor) atual.regras.push({ permite: campo === 'allow', caminho: valor });
    }
  }
  const nossos = grupos.filter((g) => g.agentes.includes(agente));
  return (nossos.length ? nossos : grupos.filter((g) => g.agentes.includes('*'))).flatMap((g) => g.regras);
}
/** Vence a regra mais comprida; no empate, a que permite. */
export function permitido(regras, caminho) {
  let melhor = null;
  for (const r of regras) {
    const fim = r.caminho.endsWith('$'), partes = (fim ? r.caminho.slice(0, -1) : r.caminho).split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
    if (!new RegExp('^' + partes.join('.*') + (fim ? '$' : '')).test(caminho)) continue;
    if (!melhor || r.caminho.length > melhor.caminho.length || (r.caminho.length === melhor.caminho.length && r.permite)) melhor = r;
  }
  return !melhor || melhor.permite;
}

/** Cache só enquanto o programa roda, quando ninguém passa outro. */
function cacheEmMemoria() { const m = new Map(); return { ler: (u) => m.get(u), guardar: (u, corpo, quando) => { m.set(u, { corpo, quando }); }, fechar() {} }; }

/**
 * baixar(url) → texto da resposta, do cache quando houver.
 * Só acessa os hosts listados, inclusive depois de redirecionamentos.
 */
export function criarCliente({ cache = cacheEmMemoria(), hosts, agente = USER_AGENT, buscar = (...a) => fetch(...a), dormir = (ms) => new Promise((r) => setTimeout(r, ms)), intervalo = 2000, tempoLimite = 10000 }) {
  const emAndamento = new Map(); // a mesma URL pedida duas vezes ao mesmo tempo vira uma requisição só
  let fila = Promise.resolve(), ultima = -Infinity;

  /** Uma requisição por vez, com o intervalo mínimo entre elas (novas tentativas também contam). */
  function naFila(url) {
    const vez = fila.then(async () => {
      const falta = ultima + intervalo - performance.now();
      if (falta > 0) await dormir(falta);
      ultima = performance.now();
      const r = await buscar(url, { headers: { 'user-agent': agente, 'accept-language': 'pt-BR,pt;q=0.9' }, redirect: 'manual', signal: AbortSignal.timeout(tempoLimite) });
      return { status: r.status, destino: r.headers.get('location'), corpo: await r.text() };
    });
    fila = vez.catch(() => {});
    return vez;
  }
  async function insistir(url) {
    for (let i = 0; ; i++) {
      let falha;
      try {
        const r = await naFila(url);
        if (r.status !== 429 && r.status < 500) return r;
        falha = new Error(`HTTP ${r.status} em ${url}`);
      } catch (e) { falha = new Error(`Falha de rede em ${url}: ${e.cause?.code || e.message}`); }
      if (i >= ESPERAS.length) throw falha;
      console.warn(`[scraper] ${falha.message}; nova tentativa em ${ESPERAS[i] / 1000}s`);
      await dormir(ESPERAS[i]);
    }
  }
  async function robots(origem) {
    const url = origem + '/robots.txt', c = await cache.ler(url);
    if (c && Date.now() - c.quando < DIA) return lerRobots(c.corpo);
    const r = await insistir(url), corpo = r.status === 200 ? r.corpo : ''; // sem robots.txt: sem restrições
    await cache.guardar(url, corpo, Date.now());
    return lerRobots(corpo);
  }
  async function baixarDaRede(inicial) {
    let url = inicial;
    for (let saltos = 0; saltos < 4; saltos++) {
      const u = new URL(url);
      if (u.protocol !== 'https:' || u.port || !hosts.includes(u.hostname)) throw new Error('Endereço fora dos sites permitidos: ' + url);
      if (!permitido(await robots(u.origin), u.pathname + u.search)) throw new Error('O robots.txt do site não permite acessar ' + url);
      const r = await insistir(url);
      if (r.status >= 300 && r.status < 400 && r.destino) { url = new URL(r.destino, url).href; continue; }
      if (r.status !== 200) throw new Error(`HTTP ${r.status} em ${url}`);
      await cache.guardar(inicial, r.corpo, Date.now());
      return r.corpo;
    }
    throw new Error('Redirecionamentos demais em ' + inicial);
  }
  return {
    async baixar(endereco) {
      const url = new URL(endereco).href, c = await cache.ler(url);
      if (c) return c.corpo;
      if (!emAndamento.has(url)) emAndamento.set(url, baixarDaRede(url).finally(() => emAndamento.delete(url)));
      return emAndamento.get(url);
    },
    fechar: () => cache.fechar(),
  };
}
