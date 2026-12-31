import { Ouvido } from './ouvido.js';
import { RastreadorTom } from './lib/tom.js';
import { criarBarras } from './barras.js';
import { criarPainel } from './painel.js';
import { VigiaTom, Confirmador } from './lib/vigia.js';
import { buscarLetras, descobrir } from './lib/internet.js';
import { enderecos } from './lib/cifraclub.js';
import { deduzirAcordes, notas12 } from './lib/harmonia.js';
import { lerCifra, transpor, usaBemol, nomeTom, lerTom, deduzirTom, perfilAcordes, silabaEm, escreverCifra, nomeNota } from './lib/cifra.js';
import { Identificador, Seguidor, palavras, normalizar, comparar, DESCONHECIDA } from './lib/letra.js';

const $ = (id) => document.getElementById(id);
const guarda = { ler: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, por: (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado */ } } };
const NATIVO = !!window.Capacitor?.isNativePlatform?.();
// No APK de teste a plataforma é o computador, alcançado pelo cabo USB (adb reverse).
const PLATAFORMA = NATIVO ? 'http://localhost:3000/' : '';
const NOTAS = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];
const seg = () => performance.now() / 1000;
const mod = (n) => ((n % 12) + 12) % 12;

let dono = guarda.ler('dono');
if (!dono) { dono = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join(''); guarda.por('dono', dono); }

let musicas = [], identificador = new Identificador([]);
let aberta = null;      // { musica, seguidor, passos, auto, ... }
let telaAtual = 'ouvir', telaAntes = 'ouvir', editando = null;

/* ---------- catálogo ---------- */
async function api(metodo, caminho = '', dados) {
  let r;
  try { r = await fetch(PLATAFORMA + 'api/musicas' + caminho, { signal: AbortSignal.timeout(8000), method: metodo, headers: { 'x-dono': dono, 'content-type': 'application/json' }, body: dados && JSON.stringify(dados) }); }
  catch { throw Object.assign(new Error('Sem conexão com a plataforma.'), { semRede: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || 'A plataforma não respondeu.');
  return j;
}
const locais = () => JSON.parse(guarda.ler('locais') || '[]');
const correcoes = () => JSON.parse(guarda.ler('correcoes') || '{}'); // acordes corrigidos só neste celular
const daInternet = () => JSON.parse(guarda.ler('net') || '[]'); // letras achadas na internet, guardadas neste celular
const salvarNet = (l) => guarda.por('net', JSON.stringify(l.slice(-80)));
const salvarLocais = (l) => guarda.por('locais', JSON.stringify(l));
function preparar(m) {
  const linhas = lerCifra(m.cifra), toks = [], linhaDe = [], posDe = []; // posDe: onde cada palavra começa na linha
  linhas.forEach((l, i) => { if (l.tipo === 'letra') for (const w of l.texto.matchAll(/[^\s-]+/g)) for (const p of palavras(w[0])) { toks.push(p); linhaDe.push(i); posDe.push(w.index); } });
  return { ...m, linhas, palavras: toks, linhaDe, posDe, tomOriginal: lerTom(m.tom) || deduzirTom(linhas), perfil: perfilAcordes(linhas), procura: normalizar([m.titulo, m.artista, ...linhas.map((l) => l.texto)].join(' ')).replace(/\s+/g, ' ') };
}
async function carregar() {
  let dados;
  try {
    for (const m of locais()) { // enviadas sem conexão: publica agora
      try { await api('POST', '', { ...m, tenhoDireito: true }); } catch (e) { if (e.semRede) throw e; continue; }
      salvarLocais(locais().filter((x) => x.id !== m.id));
    }
    dados = await api('GET'); guarda.por('catalogo', JSON.stringify(dados)); }
  catch (e) { 
    const embutidas = NATIVO ? await fetch('musicas.json').then((r) => (r.ok ? r.json() : [])).catch(() => []) : [], ids = new Set(embutidas.map((m) => m.id));
    dados = [...embutidas, ...JSON.parse(guarda.ler('catalogo') || '[]').filter((m) => !ids.has(m.id))]; if (!dados.length) $('detalhe').textContent = e.message; }
  const c = correcoes();
  dados = [...dados, ...daInternet()];
  dados = [...dados.map((m) => (c[m.id] ? { ...m, ...c[m.id], original: m } : m)), ...locais().map((m) => ({ ...m, minha: true }))];
  musicas = dados.map(preparar);
  identificador = new Identificador(musicas);
  listar();
  if (ouvido.ligado) ouvido.prepararVoz(musicas);
}

/* ---------- navegação ---------- */
function mostrar(nome) {
  if (nome !== telaAtual) telaAntes = telaAtual;
  telaAtual = nome;
  for (const t of ['ouvir', 'cifra', 'repertorio', 'enviar']) $(t).hidden = t !== nome;
  $('abas').hidden = nome === 'cifra' || nome === 'enviar';
  // o botão voltar do Android sai da cifra ou do formulário, não do aplicativo
  if ($('abas').hidden && !history.state?.dentro) history.pushState({ dentro: true }, '');
  arrumarPainel();
  barras.desenhar();
  document.querySelectorAll('#abas button').forEach((b) => b.toggleAttribute('aria-current', b.dataset.tela === nome));
  scrollTo(0, 0);
}
/** O mesmo painel de acordes serve à cifra e, se a pessoa quiser, à tela Ouvir. */
let verCampo = guarda.ler('campo') === '1', tomNoOuvir = '';
function arrumarPainel() {
  const p = $('painel'), aqui = telaAtual === 'ouvir' && verCampo;
  $('ver-campo').setAttribute('aria-pressed', String(verCampo));
  $('ouvir').classList.toggle('com-campo', verCampo);
  if (telaAtual === 'cifra') { $('cifra').append(p); painel.soltar(false); }
  else if (aqui) { $('lugar-painel').append(p); painel.soltar(true); }
  p.hidden = telaAtual !== 'cifra' && !aqui;
  if (telaAtual === 'cifra') tomNoOuvir = ''; else if (aqui) campoDoPalpite(palpite.tom);
}
function campoDoPalpite(t) { const k = t ? nomeTom(t) : ' '; if (!verCampo || k === tomNoOuvir) return; tomNoOuvir = k; painel.tom(t); }
$('ver-campo').onclick = () => { verCampo = !verCampo; guarda.por('campo', verCampo ? '1' : '0'); tomNoOuvir = ''; arrumarPainel(); barras.desenhar(); };
document.querySelectorAll('#abas button').forEach((b) => { b.onclick = () => mostrar(b.dataset.tela); });

function item(m, aoTocar) {
  const b = document.createElement('button'); b.className = 'item';
  const s = document.createElement('span'), a = document.createElement('small'), t = document.createElement('b');
  s.textContent = m.titulo; a.textContent = [m.artista, m.local && 'só neste celular', m.internet && 'letra da internet', m.original && 'acordes corrigidos'].filter(Boolean).join(', '); s.append(a);
  t.textContent = m.tomOriginal ? nomeTom(m.tomOriginal) : '';
  b.append(s, t); b.onclick = aoTocar;
  return b;
}
function listar() {
  const q = palavras($('busca').value).join(' ');
  const achadas = musicas.filter((m) => m.procura.includes(q));
  $('lista').replaceChildren(...achadas.map((m) => {
    const li = document.createElement('li');
    li.append(item(m, () => abrir(m)));
    if (m.internet && !m.original) { const e = document.createElement('button'); e.className = 'chip tira'; e.textContent = 'Remover'; e.onclick = async () => { salvarNet(daInternet().filter((x) => x.id !== m.id)); await carregar(); }; li.append(e); }
    if (m.minha) { const e = document.createElement('button'); e.className = 'chip'; e.textContent = 'Editar'; e.onclick = () => formulario(m); li.append(e); }
    return li;
  }));
  if (!achadas.length) { const li = document.createElement('li'); li.className = 'vazio'; li.textContent = 'Nenhuma música encontrada. Toque em Enviar música para adicionar a sua.'; $('lista').append(li); }
}
$('busca').oninput = () => {
  listar(); const q = $('busca').value.trim();
  $('net').hidden = q.length < 3; $('net').textContent = `Buscar “${q}” na internet`;
  $('net-lista').replaceChildren(); $('net-aviso').textContent = '';
};
$('net').onclick = async () => {
  const q = $('busca').value.trim(); $('net-aviso').textContent = 'Buscando…';
  try {
    const l = await buscarLetras(q); if ($('busca').value.trim() !== q) return;
    $('net-aviso').textContent = l.length ? '' : 'Nada encontrado. Tente o nome da música com o artista.';
    $('net-lista').replaceChildren(...l.slice(0, 20).map((m) => { const li = document.createElement('li'); li.append(item(preparar(m), () => abrir(incluir(m)))); return li; }));
  } catch (e) { $('net-aviso').textContent = e.message; }
};
/** Guarda uma letra da internet e passa a reconhecê-la como as outras. */
function incluir(m, provisoria = false) {
  const ja = musicas.find((x) => x.id === m.id); if (ja) return ja;
  if (!provisoria) salvarNet([...daInternet(), m]);
  const nova = { ...preparar(m), provisoria }; musicas = [...musicas, nova];
  identificador = new Identificador(musicas); listar();
  if (ouvido.ligado) ouvido.prepararVoz(musicas);
  return nova;
}

/** Tira da memória as letras abertas sozinhas que ninguém confirmou, para não atraírem as próximas. */
function esquecerProvisorias() {
  if (!musicas.some((m) => m.provisoria)) return;
  musicas = musicas.filter((m) => !m.provisoria);
  identificador = new Identificador(musicas); listar();
  if (ouvido.ligado) ouvido.prepararVoz(musicas);
}
/** Ficou um tempo na tela sem ser recusada: era ela, então guarda na lista. */
function guardarProvisoria(m) {
  m.provisoria = false;
  salvarNet([...daInternet(), { id: m.id, titulo: m.titulo, artista: m.artista, tom: m.tom, cifra: m.cifra, internet: true }]);
  listar();
}

/* ---------- cifra ---------- */
function desenhar() {
  const { musica: m, passos } = aberta;
  const novo = m.tomOriginal && { tonica: mod(m.tomOriginal.tonica + passos), modo: m.tomOriginal.modo };
  const bemol = novo ? usaBemol(novo) : false;
  $('c-tom').textContent = novo ? nomeTom(novo) : '–';
  const chave = novo ? nomeTom(novo) : ''; if (aberta.tomPainel !== chave) { aberta.tomPainel = chave; painel.tom(novo); }
  const nomear = (a) => (passos % 12 ? transpor(a.nome, passos, bemol) : a.nome);
  aberta.acordesDe = (i) => m.linhas[i]?.acordes.map(nomear) || [];
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  $('folha').replaceChildren(...m.linhas.map((l, i) => {
    if (l.tipo === 'secao') return el('h2', '', l.texto);
    if (l.tipo === 'vazia') return el('div', 'espaco');
    const v = el('div', 'verso'); v.dataset.i = i;
    // corta a letra nos acordes, sem deixar a quebra de linha partir uma palavra
    const fim = Math.max(l.texto.length, ...l.acordes.map((a) => a.pos + 1)), txt = l.texto.padEnd(fim);
    const cortes = new Map(l.acordes.map((a) => [a.pos, nomear(a)]));
    for (const p of txt.matchAll(/\s*\S+\s*|\s+/g)) {
      const w = el('span', 'palavra'); let ini = p.index; const ate = p.index + p[0].length;
      for (let k = ini + 1; k <= ate; k++) if (k === ate || cortes.has(k)) {
        const s = el('span', 'silaba');
        const nome = cortes.get(ini);
        if (l.acordes.length) s.classList.add('cifrada');
        if (nome) {
          const b = el('b', '', nome); b.onclick = (e) => { e.stopPropagation(); painel.escolher(nome); };
          // reserva largura só se houver outro acorde logo adiante; senão o nome passa por cima da letra
          const prox = l.acordes.find((a) => a.pos > ini);
          if (prox && prox.pos - ini < nome.length + 2) s.style.minWidth = nome.length * 0.62 + 0.35 + 'em';
          s.append(b);
          const sil = silabaEm(txt, ini), ate = sil && sil[0] <= ini ? Math.min(k, sil[1]) : ini;
          if (ate > ini) { s.append(el('u', '', txt.slice(ini, ate))); ini = ate; }
        }
        s.append(txt.slice(ini, k)); w.append(s); ini = k;
      }
      v.append(w);
    }
    const alvo = m.linhaDe.indexOf(i);
    v.onclick = () => { if (alvo >= 0) { aberta.seguidor.ir(alvo, seg()); aberta.seguir = true; marcar(true); } };
    return v;
  }));
  $('cifraclub').textContent = 'Ver no Cifra Club' + (chave ? ` em ${chave}` : '');
  marcar(false);
}
/* ---------- Cifra Club: abre a página real deles, no tom que está na tela ---------- */
const siteCC = NATIVO ? window.Capacitor.Plugins?.CifraClub : null;
let ccSozinho = guarda.ler('cc-auto') !== '0';
$('cc-auto').hidden = !siteCC;
function abrirCifraClub() {
  const { musica: m, passos } = aberta, tonica = m.tomOriginal ? mod(m.tomOriginal.tonica + passos) : null, e = enderecos(m, tonica);
  const nome = m.titulo + (tonica === null ? '' : `, tom ${nomeTom({ tonica, modo: m.tomOriginal.modo })}`);
  // pagina e tom nulos não vão: o plugin trata a falta deles
  if (siteCC) siteCC.abrir({ busca: e.busca, nome, ...(e.pagina && { pagina: e.pagina }), ...(e.tom !== null && { tom: e.tom }) }).catch(() => { $('c-aviso').textContent = 'Não consegui abrir o Cifra Club.'; });
  else window.open(e.pagina || e.busca, 'cifraclub');
}
/** Reconheceu a música e confirmou o tom pelo canto: abre uma vez só. */
function cifraClubSozinho() {
  if (!siteCC || !ccSozinho || !aberta?.sozinha || !aberta.ajustado || aberta.foiAoCC) return;
  aberta.foiAoCC = true; abrirCifraClub();
}
$('cifraclub').onclick = () => { aberta.foiAoCC = true; abrirCifraClub(); };
const mostrarCC = () => $('cc-auto').setAttribute('aria-pressed', String(ccSozinho));
$('cc-auto').onclick = () => { ccSozinho = !ccSozinho; guarda.por('cc-auto', ccSozinho ? '1' : '0'); mostrarCC(); };
mostrarCC();
const CERTO_SEM_MUSICA = { certeza: 0.99 }; // sem os acordes, maior e relativo menor se confundem: exige mais
/** pronto: { rastreador, e } quando o tom já foi confirmado antes de abrir. */
function abrir(m, posicao = null, pronto = null, sozinha = false) {
  pendente = null;
  aberta = { musica: m, seguidor: new Seguidor(m.palavras, posicao ?? 0, seg()), passos: 0, auto: true, seguir: true, vigia: new VigiaTom(m.tomOriginal && !(m.internet && !m.original) ? {} : CERTO_SEM_MUSICA), rastreador: pronto?.rastreador || novoRastreador(m), ajustado: !!pronto, sozinha, ouvidas: new Map(), sugeridas: new Set(), blocos: 0, comVoz: 0, avancou: performance.now(), comecou: posicao !== null };
  if (pronto) { aberta.vigia.partir(pronto.e); aberta.passos = passosPara(pronto.e.tonica); }
  $('c-titulo').textContent = m.titulo; $('c-artista').textContent = m.artista;
  $('c-auto').setAttribute('aria-pressed', 'true');
  $('alerta').hidden = true;
  $('nao-e').hidden = !sozinha; aberta.abriu = performance.now();
  $('corrigir').hidden = !!m.minha;
  $('retomar').hidden = true;
  mostrar('cifra'); desenhar(); marcar(posicao !== null); avisar(); acordada(); cifraClubSozinho();
}
let rolandoAte = 0;
function marcar(rolar) {
  const { musica: m, seguidor, comecou } = aberta;
  $('folha').classList.toggle('parada', !comecou);
  const i = m.linhaDe[seguidor.posicao];
  if (aberta.acordesDe) {
    let k = i; while (k >= 0 && !aberta.acordesDe(k).length) k--; // verso sem troca: segue o último acorde
    const l = aberta.acordesDe(k);
    painel.verso(m.internet && !aberta.acordesDe(i).length && aberta.vivo ? [aberta.vivo] : k === i ? l : l.slice(-1));
  }
  let atual = null;
  document.querySelectorAll('.verso').forEach((v) => { const s = comecou && +v.dataset.i === i; v.classList.toggle('atual', s); if (s) atual = v; });
  if (rolar && !comecou) { aberta.comecou = true; return marcar(true); }
  $('retomar').hidden = aberta.seguir;
  if (rolar && atual && aberta.seguir) {
    rolandoAte = performance.now() + 900;
    const y = atual.getBoundingClientRect().top + scrollY - (innerHeight - $('painel').offsetHeight) * 0.42;
    scrollTo({ top: y, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}
function soltar() { if (telaAtual === 'cifra' && aberta?.comecou && ouvido.ligado && performance.now() > rolandoAte) { aberta.seguir = false; $('retomar').hidden = false; } }
addEventListener('touchmove', () => { rolandoAte = 0; soltar(); }, { passive: true });
addEventListener('wheel', () => { rolandoAte = 0; soltar(); }, { passive: true });
$('retomar').onclick = () => { aberta.seguir = true; marcar(true); };
$('voltar').onclick = $('cancelar').onclick = () => history.back();
$('nao-e').onclick = () => { recusadas.add(aberta.musica.id); history.back(); };
addEventListener('popstate', () => {
  if (telaAtual === 'enviar') return mostrar('repertorio');
  if (telaAtual !== 'cifra') return;
  aberta = null; esquecerProvisorias(); ouvido.esquecerLetra(); recomecar(); mostrar(telaAntes === 'enviar' || telaAntes === 'cifra' ? 'ouvir' : telaAntes);
});
document.querySelectorAll('[data-passo]').forEach((b) => { b.onclick = () => {
  aberta.auto = false; $('c-auto').setAttribute('aria-pressed', 'false');
  aberta.vigia.reiniciar(); $('alerta').hidden = true;
  aberta.passos += +b.dataset.passo; desenhar(); avisar();
}; });
$('c-auto').onclick = () => { aberta.auto = !aberta.auto; if (aberta.auto) { aberta.vigia.reiniciar(); aberta.ajustado = false; $('alerta').hidden = true; } $('c-auto').setAttribute('aria-pressed', String(aberta.auto)); avisar(); };
let tam = +guarda.ler('tam') || 19;
const letra = (d) => { tam = Math.max(14, Math.min(38, tam + d)); document.documentElement.style.setProperty('--tam', tam + 'px'); guarda.por('tam', tam); };
letra(0);
document.querySelectorAll('[data-letra]').forEach((b) => { b.onclick = () => { letra(+b.dataset.letra); marcar(true); }; });

const passosPara = (tonica) => { const p = mod(tonica - aberta.musica.tomOriginal.tonica); return p > 6 ? p - 12 : p; };
function irPara(tonica) {
  const p = passosPara(tonica);
  if (p === aberta.passos) return;
  aberta.passos = p; desenhar();
}
$('alerta-sim').onclick = () => { $('alerta').hidden = true; irPara(aberta.vigia.aceitar()); avisar(); };
$('alerta-nao').onclick = () => { $('alerta').hidden = true; aberta.vigia.recusar(); };

function avisar() {
  if (!aberta) return;
  const o = aberta.musica.tomOriginal; let t;
  if (!ouvido.ligado) t = 'Toque no microfone para a cifra acompanhar o canto.';
  else if (!o && aberta.musica.internet) t = 'Letra da internet. Descobrindo o tom e os acordes enquanto você canta.';
  else if (!o) t = 'Esta música não tem acordes. A letra acompanha o canto.';
  else if (!aberta.auto) t = `Tom escolhido por você. Original: ${nomeTom(o)}.`;
  else if (!aberta.ajustado) t = `Descobrindo o tom de quem canta. Original: ${nomeTom(o)}.`;
  else t = aberta.passos % 12 === 0 ? `Cantando no tom original, ${nomeTom(o)}.` : `Cifra no tom de quem canta. Original: ${nomeTom(o)}.`;
  if (aberta.musica.internet && !aberta.musica.original && o) t = 'Letra da internet. Acordes ' + (aberta.blocos > 20 && aberta.comVoz / aberta.blocos > 0.6 ? 'sugeridos só pela melodia: confira antes de tocar.' : 'deduzidos pelo app do que ele ouve: confira.');
  if (vozFalhou && ouvido.ligado) t += ' O reconhecimento da letra não carregou: role à mão.';
  if ($('c-aviso').textContent !== t) $('c-aviso').textContent = t;
}

/* ---------- escuta ---------- */
let vozFalhou = false;
const painel = criarPainel($('painel'), { ler: guarda.ler, por: guarda.por });
const barras = criarBarras([{ el: $('barras'), n: 18 }, { el: $('c-barras'), n: 4 }]);
const ouvido = new Ouvido({
  aoMedir({ nota }) {
    $('nota').textContent = nota === null ? '–' : NOTAS[mod(Math.round(nota))];
  },
  aoMudarVoz(e) {
    vozFalhou = e === 'falhou';
    $('voz').textContent = { carregando: 'Preparando reconhecimento da letra…', pronta: 'Tom e letra ativos', falhou: 'Só o tom: o reconhecimento da letra não carregou' }[e];
    avisar();
  },
  aoOuvir(ouvidas) {
    $('ouvido').textContent = '“' + ouvidas.filter((p) => p !== DESCONHECIDA).slice(-9).join(' ') + '”';
    const agora = performance.now();
    if (aberta) {
      if (aberta.seguidor.ouvir(ouvidas, seg())) { aberta.avancou = agora; pendente = null; marcar(true); }
      pendente?.seguidor.ouvir(ouvidas, seg());
      // Emendou outra música (medley)? Troca se a atual parou de avançar.
      if (agora - aberta.avancou > 8000 && aberta.seguir && ouvido.detector.cantando()) {
        const r = identificador.identificar(ouvidas.slice(-12));
        if (r.certeza && r.lista[0].id !== aberta.musica.id && !recusadas.has(r.lista[0].id)) abrirAchada(r.lista[0]);
      }
      return;
    }
    if (telaAtual !== 'ouvir') return;
    pendente?.seguidor.ouvir(ouvidas, seg());
    const { lista, certeza, suspeita } = identificador.identificar(ouvidas);
    if (lista.length && recusadas.has(lista[0].id)) return;
    if (certeza && ouvido.detector.cantando()) return abrirAchada(lista[0]);
    busca.suspeita = suspeita ? lista[0].id : null; // só abre se a transcrição livre concordar
    if (pendente || podeProcurar) return;
    // Sem transcrição livre neste aparelho: sugere, e quem canta decide.
    const m = suspeita && musicas.find((x) => x.id === lista[0].id);
    $('candidatas').replaceChildren(...(m ? [item(m, () => abrir(m, lista[0].posicao))] : []));
  },
});

/* ---------- tom: só vale depois de confirmado ---------- */
let historico = [], livre = null, pendente = null; // pendente: música reconhecida, esperando o tom
const recusadas = new Set(); // "Não é esta": não abre de novo até parar de ouvir
let busca = {}, palpite = { tom: null, novo: '', desde: 0, parte: 0 };
function recomecar() { palpite = { tom: null, novo: '', desde: 0, parte: 0 }; $('certeza').hidden = true; historico = []; livre = { rastreador: new RastreadorTom(), confirma: new Confirmador(0.99), certo: null }; pendente = null; busca = { memoria: {}, suspeita: null, vezes: 0, quando: performance.now(), ativa: false }; $('candidatas').replaceChildren(); }
// Acordes que o próprio app deduziu não servem de prova do tom: seria confirmar o palpite com ele mesmo.
const novoRastreador = (m) => new RastreadorTom(m.tomOriginal ? { ...m.tomOriginal, perfil: m.internet && !m.original ? null : m.perfil } : null);
/** Letra sem cifra: abre logo, aproveitando o tom que a tela inicial já tenha confirmado. */
function abrirSemCifra(m, posicao) {
  const e = !aberta && livre.certo;
  if (!e || !m.internet) return abrir(m, posicao, null, true);
  m.tomOriginal = { tonica: e.tonica, modo: e.modo }; m.tom = nomeTom(m.tomOriginal);
  const rastreador = novoRastreador(m); historico.slice(-60).forEach((x) => rastreador.ouvir(x));
  abrir(m, posicao, { rastreador, e }, true);
}
/** Música reconhecida: com cifra, espera o tom ficar certo para abrir já no tom de quem canta. */
function abrirAchada({ id, posicao }) {
  const m = musicas.find((x) => x.id === id);
  if (pendente?.musica.id === id) return;
  if (!m.tomOriginal) { $('candidatas').replaceChildren(); return abrirSemCifra(m, posicao); }
  const r = novoRastreador(m), confirma = new Confirmador(), b = aberta ? historico.slice(-40) : historico;
  b.forEach((x, i) => confirma.ouvir(r.ouvir(x), seg() - (b.length - i) / 2)); // aproveita tudo o que já foi cantado
  pendente = { musica: m, rastreador: r, confirma, seguidor: new Seguidor(m.palavras, posicao, seg()) };
  if (!aberta) $('candidatas').replaceChildren(item(m, () => { const p = pendente; abrir(m, p?.seguidor.posicao ?? posicao); }));
}

const diario = window.diarioTom = [];
function seguirCifra(bloco, som, agora) {
  const m = aberta.musica, v = aberta.vigia, d = ouvido.detector;
  if (m.provisoria && agora - aberta.abriu > 45000) guardarProvisoria(m);
  if (aberta.comecou && d.nivel > 0.004 && aberta.seguidor.avancar(agora / 1000)) marcar(true);
  if (!m.tomOriginal && !m.internet) return;
  const e = aberta.rastreador.ouvir(bloco), r = v.ouvir(e, agora / 1000);
  // Só na memória, sem áudio: as notas ouvidas, para entender um erro depois.
  diario.push({ t: Math.round(agora), id: m.id, e: [e.tonica, +e.confianca.toFixed(2)], r, nivel: +d.nivel.toFixed(4), b: [...bloco].flatMap((x, i) => (x > 0.01 ? [i, +x.toFixed(2)] : [])) });
  if (diario.length > 1500) diario.shift();
  if (r === 'adotar') {
    aberta.ajustado = true;
    if (!m.tomOriginal) { // letra sem cifra: o primeiro tom confirmado passa a ser o da música
      m.tomOriginal = { tonica: e.tonica, modo: e.modo }; m.tom = nomeTom(m.tomOriginal);
      aberta.rastreador = novoRastreador(m); historico.slice(-60).forEach((x) => aberta.rastreador.ouvir(x));
      desenhar();
    } else if (aberta.auto) irPara(e.tonica);
    cifraClubSozinho();
  }
  if (r === 'avisar' && aberta.auto) {
    const t = nomeTom({ ...m.tomOriginal, tonica: e.tonica });
    $('alerta-txt').textContent = `Parece que o tom mudou para ${t}`; $('alerta-sim').textContent = `Mudar para ${t}`;
    $('alerta').hidden = false;
  }
  if (r === 'retirar') $('alerta').hidden = true;
  if (m.internet && !m.original) harmonizar(som, e, agora);
  avisar();
}
/** Letra sem cifra: junta as notas ouvidas em cada palavra e escreve os acordes dos versos já cantados. */
function harmonizar(som, e, agora) {
  const m = aberta.musica, pos = aberta.seguidor.posicao;
  if (!aberta.comecou || agora - aberta.avancou > 6000 || !som.some((x) => x)) return;
  aberta.blocos++; if (ouvido.detector.notas.slice(-8).filter((n) => n !== null).length >= 5) aberta.comVoz++;
  const c = notas12(som, e.cents), a = aberta.ouvidas.get(pos) || new Float64Array(12);
  for (let n = 0; n < 12; n++) a[mod(n - aberta.passos)] += c[n]; // guarda no tom original da cifra
  aberta.ouvidas.set(pos, a);
  if (!m.tomOriginal) return;
  const nome = (x) => nomeNota(x.raiz, m.tomOriginal) + x.sufixo;
  const seq = deduzirAcordes(m.palavras.slice(0, pos + 1).map((_, i) => aberta.ouvidas.get(i) || null), m.tomOriginal);
  const vivo = nome(seq[pos]); aberta.vivo = aberta.passos % 12 ? transpor(vivo, aberta.passos, usaBemol({ ...m.tomOriginal, tonica: mod(m.tomOriginal.tonica + aberta.passos) })) : vivo;
  const atual = m.linhaDe[pos]; let mudou = false;
  if (atual !== aberta.ultimaLinha) {
    aberta.ultimaLinha = atual;
    const porLinha = new Map();
    for (let i = 0; i < pos; i++) { const l = m.linhaDe[i]; if (l === atual) continue; if (!porLinha.has(l)) porLinha.set(l, []); porLinha.get(l).push(i); }
    for (const [k, toks] of porLinha) {
      const l = m.linhas[k];
      if ((l.acordes.length && !aberta.sugeridas.has(k)) || toks.filter((i) => aberta.ouvidas.has(i)).length < Math.max(2, toks.length / 3)) continue;
      const acordes = toks.flatMap((i, j) => (j === 0 || nome(seq[i]) !== nome(seq[i - 1]) ? [{ pos: m.posDe[i], nome: nome(seq[i]) }] : []));
      for (const [q, x] of m.linhas.entries()) if (q === k || (x.tipo === 'letra' && x.texto === l.texto && !x.acordes.length)) { // refrão igual, acordes iguais
        if (JSON.stringify(x.acordes) !== JSON.stringify(acordes)) { x.acordes = acordes.map((y) => ({ ...y })); mudou = true; }
        aberta.sugeridas.add(q);
      }
    }
  }
  if (mudou) {
    m.cifra = escreverCifra(m.linhas); m.perfil = perfilAcordes(m.linhas);
    salvarNet(daInternet().map((x) => (x.id === m.id ? { ...x, cifra: m.cifra, tom: m.tom } : x)));
    desenhar();
  } else marcar(false);
}

/* ---------- música fora da lista ---------- */
const transcritor = NATIVO ? window.Capacitor.Plugins?.Transcrever : null;
let podeProcurar = false;
transcritor?.disponivel().then((r) => { podeProcurar = r.sim; }).catch(() => {});
async function procurar(agora) {
  if (!podeProcurar || busca.ativa || pendente || aberta || telaAtual !== 'ouvir' || ouvido.guardado < (busca.suspeita ? 8 : 12) * 16000 || agora - busca.quando < (busca.suspeita ? 2500 : 5000) || !ouvido.detector.cantando()) return;
  const b = busca; b.ativa = true; // recomecar() troca o objeto: resultado atrasado é descartado
  const vale = () => b === busca && ouvido.ligado && !pendente && !aberta && telaAtual === 'ouvir';
  try {
    $('voz').textContent = 'Procurando a música…';
    const t0 = performance.now(), { texto } = await transcritor.transcrever({ audio: ouvido.trecho(), ritmo: 3 });
    if (!vale()) return;
    const ouvidas = palavras(texto), avanco = () => Math.round((performance.now() - t0) / 1000);
    const daLista = musicas.filter((m) => !recusadas.has(m.id)).map((m) => ({ id: m.id, ...comparar(ouvidas, m.palavras) })).sort((x, y) => y.pontos - x.pontos)[0];
    // Dois ouvidos independentes concordando valem mais: aí basta um trecho menor.
    const doisConcordam = daLista?.id === b.suspeita && daLista.fortes >= 2 && daLista.pontos >= 2.5;
    if (daLista && (doisConcordam || (daLista.fortes >= 3 && daLista.certas >= 5 && daLista.pontos >= 3.5))) return abrirAchada(daLista);
    const { certa } = await descobrir(texto, b.memoria);
    if (!vale()) return;
    if (certa && !recusadas.has(certa.musica.id)) { const m = incluir(certa.musica, true); return abrirSemCifra(m, Math.min(m.palavras.length - 1, certa.posicao + avanco())); }
    if (++b.vezes >= 3) { // ainda não achou: oferece o caminho certo, pelo nome
      const c = document.createElement('button'); c.className = 'chip pelo-nome'; c.textContent = 'Não achei ainda. Buscar pelo nome';
      c.onclick = () => { mostrar('repertorio'); $('busca').focus(); };
      if (!$('candidatas').children.length) $('candidatas').replaceChildren(c);
    }
  } catch { /* sem internet ou sem reconhecedor: tenta de novo adiante */ }
  finally { b.ativa = false; b.quando = performance.now(); if (b === busca && ouvido.ligado) $('voz').textContent = 'Tom e letra ativos'; }
}

const confirmado = (g) => !!palpite.tom && nomeTom(palpite.tom) === nomeTom(g);
/** Mostra desde cedo o tom mais provável e quanto o app acredita nele, para o músico já ir testando. */
function mostrarPalpite(rastreador, certo, agora) {
  const l = rastreador.cantado >= 1.5 ? rastreador.palpites() : [];
  if (l.length) {
    const nome = nomeTom(l[0]);
    if (nome !== palpite.novo) { palpite.novo = nome; palpite.desde = agora; }
    // só troca o palpite se o novo se mantiver na frente: a tela não fica pulando
    if (!palpite.tom || (nome !== nomeTom(palpite.tom) && agora - palpite.desde >= 1500)) { palpite.tom = { tonica: l[0].tonica, modo: l[0].modo }; palpite.parte = l[0].parte; }
  }
  const t = palpite.tom, firme = !!certo && confirmado(certo);
  $('tom').textContent = t ? nomeTom(t) : '…';
  $('tom').classList.toggle('vago', !firme);
  $('certeza').hidden = !t;
  if (!t || !l.length) return;
  const eh = (x) => x.tonica === t.tonica && x.modo === t.modo, atual = l.find(eh)?.parte || 0;
  palpite.parte += 0.5 * (atual - palpite.parte);
  const pc = Math.min(99, Math.round(100 * palpite.parte)); // nunca promete 100%
  $('certeza-n').textContent = `${pc}% de confiança`; $('certeza-barra').style.width = pc + '%';
  const outros = l.filter((x) => !eh(x) && x.parte >= 0.05).slice(0, 2).map((x) => `${nomeTom(x)} ${Math.round(100 * x.parte)}%`);
  $('outros').textContent = outros.length ? 'ou ' + outros.join(', ') : '';
  const dois = l.filter((x) => !eh(x))[0], maior = t.modo === 'maior' ? t : dois, menor = t.modo === 'maior' ? dois : t;
  palpite.relativos = !firme && dois?.parte >= 0.15 && maior?.modo === 'maior' && menor?.modo === 'menor' && mod(maior.tonica + 9) === menor.tonica ? `${nomeTom(t)} e ${nomeTom(dois)} usam os mesmos acordes` : '';
  campoDoPalpite(t);
}

setInterval(() => {
  if (!ouvido.ligado) return;
  const agora = performance.now(), d = ouvido.detector, bloco = d.tirarBloco(), som = d.tirarSom();
  historico.push(bloco); if (historico.length > 120) historico.shift();
  if (pendente) {
    const p = pendente, e = p.rastreador.ouvir(bloco);
    if (d.nivel > 0.004) p.seguidor.avancar(agora / 1000);
    if (p.confirma.ouvir(e, agora / 1000)) { $('candidatas').replaceChildren(); abrir(p.musica, p.seguidor.posicao, { rastreador: p.rastreador, e }, true); return; }
  }
  if (aberta) return seguirCifra(bloco, som, agora);
  const certo = livre.confirma.ouvir(livre.rastreador.ouvir(bloco), agora / 1000);
  if (certo) livre.certo = certo;
  const g = livre.certo;
  mostrarPalpite((pendente || livre).rastreador, g, agora);
  $('detalhe').textContent = pendente ? 'Achei a música. Confirmando o seu tom…'
    : g && confirmado(g) ? `${NOTAS[g.tonica]} ${g.modo}` + (Math.abs(g.cents) >= 15 ? `, ${Math.abs(g.cents)} cents ${g.cents > 0 ? 'acima' : 'abaixo'} do diapasão` : '')
      : palpite.relativos ? palpite.relativos
      : livre.rastreador.cantado > 1 ? 'Palpite de tom, continue cantando' : 'Ouvindo…';
  procurar(agora);
}, 500);

async function alternar() {
  if (ouvido.ligado) { recusadas.clear(); ouvido.desligar(); barras.desligar(); $('voz').textContent = ''; }
  else {
    try { recomecar(); await ouvido.ligar(musicas); barras.ligar(ouvido.analisador); $('tom').textContent = '…'; $('tom').classList.add('vago'); }
    catch (e) {
      const msg = !navigator.mediaDevices ? 'O microfone só funciona em endereço https.' : e.name === 'NotAllowedError' ? 'Permita o uso do microfone nas configurações do navegador.' : 'Não consegui abrir o microfone: ' + e.message;
      $('detalhe').textContent = msg; $('c-aviso').textContent = msg; return;
    }
  }
  const l = ouvido.ligado;
  document.body.classList.toggle('ouvindo', l);
  $('ligar-txt').textContent = l ? 'Parar' : 'Ouvir'; $('c-ouvir').setAttribute('aria-label', l ? 'Parar de ouvir' : 'Ouvir');
  $('ligar').classList.toggle('parar', l); $('c-ouvir').setAttribute('aria-pressed', String(l));
  if (!l) { $('certeza').hidden = true; $('tom').textContent = 'Cante'; $('tom').classList.add('vago'); $('nota').textContent = '–'; $('detalhe').textContent = 'e eu encontro o tom e a música'; $('candidatas').replaceChildren(); $('ouvido').textContent = ''; }
  avisar(); acordada();
}
$('ligar').onclick = $('c-ouvir').onclick = alternar;

let trava = null;
async function acordada() {
  if (!(ouvido.ligado || telaAtual === 'cifra')) { trava?.release().catch(() => {}); trava = null; return; }
  if (!trava || trava.released) trava = await navigator.wakeLock?.request('screen').catch(() => null);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { ouvido.ctx?.resume(); acordada(); } });

/* ---------- envio ---------- */
const f = $('form');
function formulario(m = null, corrigir = false) {
  editando = m && corrigir ? { ...m, corrigir } : m; f.reset(); $('e-erro').textContent = '';
  $('e-tela').textContent = corrigir ? 'Corrigir acordes' : m ? 'Editar música' : 'Enviar música';
  $('apagar').hidden = corrigir ? !m.original : !m; $('apagar').textContent = corrigir ? 'Voltar aos acordes originais' : 'Apagar música';
  $('e-ajuda').hidden = !corrigir; f.elements.direito.required = !corrigir; f.elements.direito.closest('label').hidden = corrigir;
  for (const k of ['titulo', 'artista']) f.elements[k].closest('label').hidden = corrigir;
  f.querySelector('.principal').textContent = corrigir ? 'Salvar neste celular' : 'Publicar';
  if (m) for (const k of ['titulo', 'artista', 'tom', 'cifra']) f.elements[k].value = m[k];
  mostrar('enviar');
}
$('nova').onclick = () => formulario();
$('corrigir').onclick = () => { const m = aberta.musica; aberta = null; formulario(m, true); };
f.onsubmit = async (ev) => {
  ev.preventDefault();
  const d = Object.fromEntries(['titulo', 'artista', 'tom', 'cifra'].map((k) => [k, f.elements[k].value]));
  const guardarAqui = () => salvarLocais([...locais().filter((x) => x.id !== editando?.id), { ...d, id: editando?.id || 'local-' + Date.now(), local: true }]);
  try {
    if (editando?.corrigir) {
      if (d.tom && !lerTom(d.tom)) throw new Error('Tom inválido. Use, por exemplo, G, Bb ou F#m.');
      if (!lerCifra(d.cifra).some((l) => palavras(l.texto).length)) throw new Error('A letra não pode ficar vazia.');
      guarda.por('correcoes', JSON.stringify({ ...correcoes(), [editando.id]: { cifra: d.cifra, tom: d.tom } }));
    } else if (editando?.local) guardarAqui();
    else await api(editando ? 'PUT' : 'POST', editando ? '/' + editando.id : '', { ...d, tenhoDireito: f.elements.direito.checked });
    await carregar(); history.back();
  } catch (e) {
    if (e.semRede && !editando) { guardarAqui(); await carregar(); return history.back(); }
    $('e-erro').textContent = e.message;
  }
};
$('apagar').onclick = async () => {
  if (editando.corrigir) {
    const c = correcoes(); delete c[editando.id]; guarda.por('correcoes', JSON.stringify(c));
    await carregar(); return history.back();
  }
  if (!confirm(`Apagar “${editando.titulo}” para todos os usuários?`)) return;
  try {
    if (editando.local) salvarLocais(locais().filter((x) => x.id !== editando.id)); else await api('DELETE', '/' + editando.id);
    await carregar(); history.back();
  } catch (e) { $('e-erro').textContent = e.message; }
};

if (!NATIVO && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (history.state?.dentro) history.replaceState(null, '');
barras.desenhar();
recomecar();
carregar();
