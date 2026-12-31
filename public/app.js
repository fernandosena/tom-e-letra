import { Ouvido } from './ouvido.js';
import { RastreadorTom } from './lib/tom.js';
import { criarBarras } from './barras.js';
import { criarPainel } from './painel.js';
import { VigiaTom, Confirmador } from './lib/vigia.js';
import { buscarLetras, descobrir } from './lib/internet.js';
import { buscarHinos } from './lib/harpa.js';
import { hinario } from './lib/hinario.js';
import { searchSongs, getSong, descobrirNoCifraClub, acharPagina, paraOApp, lerSoLetra, idDaPagina, buscarPeloCelular } from './lib/raspagem.js';
import { deduzirAcordes, notas12 } from './lib/harmonia.js';
import { lerCifra, transpor, usaBemol, nomeTom, lerTom, deduzirTom, perfilAcordes, silabaEm, escreverCifra, nomeNota, tonicaPara } from './lib/cifra.js';
import { Identificador, Seguidor, palavras, normalizar, comparar, DESCONHECIDA } from './lib/letra.js';

const $ = (id) => document.getElementById(id);
const guarda = { ler: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, por: (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado */ } } };
const NATIVO = !!window.Capacitor?.isNativePlatform?.();
// O aplicativo funciona sozinho: busca na internet e guarda tudo no celular. Só a versão do navegador usa o servidor.
if (NATIVO) buscarPeloCelular(window.Capacitor.Plugins.CapacitorHttp);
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
  try { r = await fetch('api/musicas' + caminho, { signal: AbortSignal.timeout(8000), method: metodo, headers: { 'x-dono': dono, 'content-type': 'application/json' }, body: dados && JSON.stringify(dados) }); }
  catch { throw Object.assign(new Error('Sem conexão com a plataforma.'), { semRede: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || 'A plataforma não respondeu.');
  return j;
}
const locais = () => JSON.parse(guarda.ler('locais') || '[]');
const correcoes = () => JSON.parse(guarda.ler('correcoes') || '{}'); // acordes corrigidos só neste celular
const daInternet = () => JSON.parse(guarda.ler('net') || '[]'); // histórico: músicas achadas na internet, guardadas neste celular
const salvarNet = (l) => guarda.por('net', JSON.stringify(l.slice(-300)));
const salvarLocais = (l) => guarda.por('locais', JSON.stringify(l));
function preparar(m) {
  const linhas = lerCifra(m.cifra), toks = [], linhaDe = [], posDe = []; // posDe: onde cada palavra começa na linha
  linhas.forEach((l, i) => { if (l.tipo === 'letra') for (const w of l.texto.matchAll(/[^\s-]+/g)) for (const p of palavras(w[0])) { toks.push(p); linhaDe.push(i); posDe.push(w.index); } });
  return { ...m, linhas, palavras: toks, linhaDe, posDe, tomOriginal: lerTom(m.tom) || deduzirTom(linhas), perfil: perfilAcordes(linhas), procura: normalizar([m.titulo, m.artista, ...linhas.map((l) => l.texto)].join(' ')).replace(/\s+/g, ' ') };
}
async function carregar() {
  let dados = [];
  if (!NATIVO) try {
    for (const m of locais()) { // enviadas sem conexão: publica agora
      try { await api('POST', '', { ...m, tenhoDireito: true }); } catch (e) { if (e.semRede) throw e; continue; }
      salvarLocais(locais().filter((x) => x.id !== m.id));
    }
    dados = await api('GET'); guarda.por('catalogo', JSON.stringify(dados)); }
  catch (e) { 
    dados = JSON.parse(guarda.ler('catalogo') || '[]').filter((m) => !m.dominioPublico); if (!dados.length) $('detalhe').textContent = e.message; }
  const c = correcoes();
  dados = [...dados, ...daInternet()];
  dados = [...dados.map((m) => (c[m.id] ? { ...m, ...c[m.id], original: m } : m)), ...locais().map((m) => ({ ...m, minha: true }))];
  musicas = dados.map(preparar);
  atualizarLista(); consertarGuardadas(); completarHinos();
}

/* ---------- navegação ---------- */
function mostrar(nome) {
  if (nome !== telaAtual) telaAntes = telaAtual;
  telaAtual = nome;
  for (const t of ['ouvir', 'cifra', 'repertorio', 'enviar', 'musica']) $(t).hidden = t !== nome;
  $('abas').hidden = nome === 'cifra' || nome === 'enviar' || nome === 'musica';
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
  else if (aqui) { $('lugar-painel').append(p); painel.soltar(true); painel.escolhido(tomEscolhido); }
  p.hidden = telaAtual !== 'cifra' && !aqui;
  if (telaAtual === 'cifra') tomNoOuvir = ''; else if (aqui) campoDoPalpite(tomEscolhido || palpite.tom);
}
function campoDoPalpite(t) { const k = t ? nomeTom(t) : ' '; if (!verCampo || k === tomNoOuvir) return; tomNoOuvir = k; painel.tom(t); }
/** Quem canta já sabe o tom: vale para a próxima cifra aberta, sem esperar o app confirmar. Tocar de novo desfaz. */
let tomEscolhido = null;
function escolherTom(t) {
  if (telaAtual === 'cifra') return definirTom(t);
  tomEscolhido = tomEscolhido && nomeTom(tomEscolhido) === nomeTom(t) ? null : t;
  painel.escolhido(tomEscolhido); campoDoPalpite(tomEscolhido || palpite.tom);
  if (tomEscolhido && escolhida) return abrir(escolhida, ouvido.ligado ? pendente?.seguidor.posicao ?? 0 : null);
  if (tomEscolhido && pendente && !aberta) return abrir(pendente.musica, pendente.seguidor.posicao, null, true); // a música já foi achada: só faltava o tom
  mostrarEscolhido();
}
/** Na cifra: leva a música para o tom tocado. Se ela só tem a letra, este passa a ser o tom dela. */
function definirTom(t) {
  const m = aberta.musica;
  if (m.tomOriginal) aberta.passos = passosPara(tonicaPara(t, m.tomOriginal));
  else {
    m.tomOriginal = t; m.tom = nomeTom(t); aberta.passos = 0; aberta.rastreador = novoRastreador(m);
    salvarNet(daInternet().map((x) => (x.id === m.id ? { ...x, tom: m.tom } : x))); listar();
  }
  aberta.auto = false; aberta.ajustado = true; $('c-auto').setAttribute('aria-pressed', 'false');
  aberta.vigia.reiniciar(); $('alerta').hidden = true;
  verTons(false); desenhar(); avisar();
}
function verTons(v) { $('painel').classList.toggle('tons-abertos', v); $('c-tom').setAttribute('aria-expanded', String(v)); }
$('c-tom').onclick = () => verTons(!$('painel').classList.contains('tons-abertos'));
function mostrarEscolhido() {
  const t = tomEscolhido;
  $('tom').textContent = t ? nomeTom(t) : !ouvido.ligado ? 'Cante' : palpite.tom ? nomeTom(palpite.tom) : '…';
  $('tom').classList.toggle('vago', !t);
  if (t) $('certeza').hidden = true;
  $('detalhe').textContent = t ? `${NOTAS[t.tonica]} ${t.modo}, escolhido por você. ` + (ouvido.ligado ? 'Procurando a música…' : 'Toque em Ouvir e cante.') : ouvido.ligado ? 'Ouvindo…' : 'e eu encontro o tom e a música';
}
$('ver-campo').onclick = () => { verCampo = !verCampo; guarda.por('campo', verCampo ? '1' : '0'); tomNoOuvir = ''; arrumarPainel(); barras.desenhar(); };
document.querySelectorAll('#abas button').forEach((b) => { b.onclick = () => mostrar(b.dataset.tela); });

const doHistorico = (m) => !!(m.internet || m.cifraClub);
function dia(t) {
  const d = new Date(t), ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
  return d.toDateString() === new Date().toDateString() ? 'hoje' : d.toDateString() === ontem.toDateString() ? 'ontem' : d.toLocaleDateString('pt-BR');
}
function item(m, aoTocar) {
  const b = document.createElement('button'); b.className = 'item';
  const s = document.createElement('span'), a = document.createElement('small'), t = document.createElement('b');
  s.textContent = m.titulo; a.textContent = [m.artista, m.local && 'só neste celular', m.internet && 'letra da internet', m.cifraClub && 'do Cifra Club', m.quando && dia(m.quando), m.original && 'acordes corrigidos'].filter(Boolean).join(', '); s.append(a);
  t.textContent = m.tomOriginal ? nomeTom(m.tomOriginal) : '';
  b.append(s, t); b.onclick = aoTocar;
  return b;
}
/** Botão que deixa a música escolhida e volta para a tela Ouvir, só para descobrir o tom. */
function cantar(aoTocar) { const b = document.createElement('button'); b.className = 'chip cantar'; b.textContent = 'Cantar'; b.onclick = aoTocar; return b; }
function listar() {
  const q = palavras($('busca').value).join(' ');
  const achadas = musicas.filter((m) => m.procura.includes(q)).sort((a, b) => (b.quando || 0) - (a.quando || 0)); // as mais recentes primeiro
  $('lista').replaceChildren(...achadas.map((m) => {
    const li = document.createElement('li');
    li.append(item(m, () => abrir(m)), cantar(() => escolher(m)));
    if (doHistorico(m)) { const e = document.createElement('button'); e.className = 'fechar'; e.setAttribute('aria-label', 'Remover ' + m.titulo); e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'; e.onclick = () => { if (!m.original || confirm(`Remover “${m.titulo}” e os acordes que você corrigiu?`)) tirarDoHistorico(m.id); }; li.append(e); }
    if (m.minha) { const e = document.createElement('button'); e.className = 'chip'; e.textContent = 'Editar'; e.onclick = () => formulario(m); li.append(e); }
    return li;
  }));
  if (!achadas.length) { const li = document.createElement('li'); li.className = 'vazio'; li.textContent = q ? 'Nenhuma música com esse nome no histórico. Busque abaixo.' : 'Seu histórico está vazio. As músicas que o app encontrar ficam guardadas aqui.'; $('lista').append(li); }
}
$('busca').oninput = () => {
  if (listaAtual === 'harpa') return listarHarpa();
  listar(); const q = $('busca').value.trim();
  $('cc-buscar').hidden = q.length < 3; $('cc-buscar').textContent = `Buscar “${q}” na internet`;
  $('cc-lista').replaceChildren(); $('cc-aviso').textContent = '';
};
/* ---------- Harpa Cristã ---------- */
let listaAtual = 'historico';
function verLista(qual) {
  listaAtual = qual; $('l-harpa').hidden = qual !== 'harpa'; $('l-historico').hidden = qual === 'harpa';
  document.querySelectorAll('[data-lista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lista === qual)));
  $('busca').value = ''; $('busca').placeholder = qual === 'harpa' ? 'Número ou nome do hino' : 'Buscar por nome, artista ou trecho';
  $('busca').dispatchEvent(new Event('input'));
}
document.querySelectorAll('[data-lista]').forEach((b) => { b.onclick = () => verLista(b.dataset.lista); });
function listarHarpa() {
  const l = buscarHinos($('busca').value);
  $('h-aviso').textContent = l.length ? '' : 'Nenhum hino com esse número ou nome.';
  $('h-lista').replaceChildren(...l.map(([n, titulo]) => {
    const li = document.createElement('li'), b = document.createElement('button'), num = document.createElement('span'), s = document.createElement('span');
    b.className = 'item'; num.className = 'numero'; num.textContent = n; s.textContent = titulo; b.append(num, s); b.onclick = () => hino(n, titulo, abrir);
    li.append(b, cantar(() => hino(n, titulo, escolher)));
    return li;
  }));
}
/** Do histórico, se já foi aberto antes; senão, dos que vêm no aplicativo; em último caso, do Cifra Club. */
function hino(n, titulo, usar) {
  const ja = musicas.find((m) => m.hino === n);
  if (ja) return usar(ja);
  scrollTo({ top: 0 }); return trazer({ title: `${titulo} - ${n}`, artist: 'Harpa Cristã', hino: n }, $('h-aviso'), usar);
}

/* ---------- letra e cifra raspadas do Cifra Club (uso educacional) ---------- */
$('cc-buscar').onclick = async () => {
  const q = $('busca').value.trim(), mudou = () => $('busca').value.trim() !== q;
  $('cc-aviso').textContent = 'Buscando…'; $('cc-lista').replaceChildren();
  try {
    const l = await searchSongs(q); if (mudou()) return;
    if (!l.length) return await buscarSoLetra(q, mudou);
    $('cc-aviso').textContent = '';
    $('cc-lista').replaceChildren(...l.map((m) => { const li = document.createElement('li'); li.append(item({ titulo: m.title, artista: m.artist }, () => trazer(m, $('cc-aviso'))), cantar(() => trazer(m, $('cc-aviso'), escolher))); return li; }));
  } catch (e) { if (!mudou()) $('cc-aviso').textContent = e.message; }
};
/** O Cifra Club não tem: resta a letra, e o app deduz os acordes. */
async function buscarSoLetra(q, mudou) {
  const l = await buscarLetras(q); if (mudou()) return;
  $('cc-aviso').textContent = l.length ? 'O Cifra Club não tem esta música. Achei só a letra, sem cifra:' : 'Nada encontrado. Tente o nome da música com o artista.';
  $('cc-lista').replaceChildren(...l.slice(0, 20).map((m) => { const li = document.createElement('li'); li.append(item(preparar(m), () => abrir(incluir(m))), cantar(() => escolher(incluir(m)))); return li; }));
}
/**
 * → a música no formato do app. No celular o site recusa o pedido da página, e isso é respeitado: vem a letra, de outra
 * fonte, e o app deduz os acordes. O site nunca é aberto para isso.
 */
async function baixarMusica(m, url) { return paraOApp(await (NATIVO ? lerSoLetra({ ...m, url }) : getSong(url))); }
let trazendo = null; // só vale o último toque
/** Copia a música do Cifra Club para o app e abre na tela de cifra, onde dá para mudar o tom e corrigir. */
async function trazer(m, aviso, usar = abrir) {
  const vez = trazendo = {}, tela = telaAtual;
  aviso.textContent = 'Trazendo a música…';
  try {
    const pronto = (await hinario()).pronto(m); if (trazendo !== vez || telaAtual !== tela || aberta) return;
    if (pronto) { aviso.textContent = ''; return usar(incluir(pronto)); }
    const url = m.url || (await acharPagina(m)).url; if (trazendo !== vez || telaAtual !== tela || aberta) return;
    const nova = { ...await baixarMusica(m, url), ...(m.hino && { hino: m.hino }) }; if (trazendo !== vez || telaAtual !== tela || aberta) return;
    aviso.textContent = ''; usar(incluir(nova));
  } catch (e) { if (trazendo === vez) aviso.textContent = e.message; }
}
/** Música guardada só com a letra: troca pela versão com cifra. */
async function trocarPelaCifra() {
  const m = aberta.musica, b = $('c-achar');
  if (b.disabled || (m.original && !confirm('Trocar pela cifra do Cifra Club? Os acordes que você corrigiu aqui serão perdidos.'))) return;
  b.disabled = true; b.textContent = 'Buscando a cifra…';
  try {
    let nova = (await hinario()).pronto(m);
    if (!nova) {
      const url = m.url || (await acharPagina({ title: m.titulo, artist: m.artista })).url; if (aberta?.musica !== m) return;
      nova = { ...await baixarMusica({ title: m.titulo, artist: m.artista }, url), ...(m.hino && { hino: m.hino }) };
    }
    if (aberta?.musica !== m) return;
    if (nova.internet) throw new Error('O Cifra Club também só tem a letra desta música.');
    const antes = telaAntes, era = aberta, tom = m.tomOriginal && { tonica: mod(m.tomOriginal.tonica + era.passos), modo: m.tomOriginal.modo };
    tirarDoHistorico(m.id); const cifrada = incluir(nova);
    abrir(cifrada, era.comecou ? Math.min(cifrada.palavras.length - 1, era.seguidor.posicao) : null); telaAntes = antes;
    if (tom && cifrada.tomOriginal) { // continua no tom em que já estava
      aberta.passos = passosPara(tonicaPara(tom, cifrada.tomOriginal)); aberta.ajustado = true; aberta.auto = era.auto;
      $('c-auto').setAttribute('aria-pressed', String(era.auto)); desenhar(); avisar();
    }
  } catch (e) { if (aberta?.musica === m) $('c-aviso').textContent = e.message; }
  finally { b.disabled = false; b.textContent = 'Buscar a cifra desta música'; }
}
$('c-achar').onclick = trocarPelaCifra;
let raspada = null, voltaDaCifra = 'repertorio'; // a original pedida por último: resposta atrasada de outra é ignorada
async function abrirRaspada(m) {
  raspada = m;
  $('m-titulo').textContent = m.title; $('m-artista').textContent = m.artist; $('m-link').href = m.url;
  if (telaAtual !== 'musica') voltaDaCifra = telaAntes;
  $('m-conteudo').hidden = $('m-tentar').hidden = true; $('m-aviso').textContent = 'Carregando…';
  if (telaAtual !== 'musica') mostrar('musica');
  try {
    const s = await getSong(m.url); if (raspada !== m) return;
    $('m-titulo').textContent = s.title; $('m-artista').textContent = s.artist; $('m-link').href = s.url;
    $('m-cifra').textContent = s.chord; $('m-letra').textContent = s.lyrics || 'Esta música não tem letra.';
    $('m-aviso').textContent = ''; $('m-conteudo').hidden = false; verRaspada('cifra');
  } catch (e) { if (raspada === m) { $('m-aviso').textContent = e.message; $('m-tentar').hidden = false; } }
}
function verRaspada(qual) {
  $('m-cifra').hidden = qual !== 'cifra'; $('m-letra').hidden = qual !== 'letra';
  document.querySelectorAll('[data-ver]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ver === qual)));
}
document.querySelectorAll('[data-ver]').forEach((b) => { b.onclick = () => verRaspada(b.dataset.ver); });
$('m-tentar').onclick = () => abrirRaspada(raspada);

/** Música achada sozinha e ainda não confirmada fica no histórico, mas não atrai os próximos cantos. */
const reconheciveis = () => musicas.filter((m) => !m.naoConfirmada || m.provisoria);
function atualizarLista() {
  identificador = new Identificador(reconheciveis()); listar();
  if (ouvido.ligado) ouvido.prepararVoz(reconheciveis());
}
/** Uma versão anterior embaralhava acordes no fim do verso ("[[F7]G]"): baixa de novo as músicas atingidas. */
async function consertarGuardadas() {
  for (const m of musicas.filter((x) => x.cifraClub && /\[[^\]\n]*\[/.test((x.original || x).cifra))) {
    try { const { cifra } = paraOApp(await getSong(m.url)); salvarNet(daInternet().map((x) => (x.id === m.id ? { ...x, cifra } : x))); if (!m.original) Object.assign(m, preparar({ ...m, cifra })); }
    catch { return; } // sem conexão: tenta na próxima vez que abrir o app
  }
}
/** Hinos guardados só com a letra, de antes de as cifras virem no aplicativo: recebem a cifra. */
async function completarHinos() {
  const h = await hinario();
  for (const m of musicas.filter((x) => x.internet && !x.original && x !== aberta?.musica)) {
    const p = h.pronto(m); if (!p || p.internet) continue;
    const nova = { ...preparar(p), quando: m.quando, naoConfirmada: !!m.naoConfirmada };
    tirarDoHistorico(m.id); gravar(nova); musicas = [...musicas.filter((x) => x.id !== nova.id), nova]; atualizarLista();
  }
}
/** Grava no histórico deste celular, sem as correções, que são guardadas à parte. */
function gravar(m) {
  const o = m.original || m;
  salvarNet([...daInternet().filter((x) => x.id !== m.id), { id: o.id, titulo: o.titulo, artista: o.artista, tom: o.tom, cifra: o.cifra, quando: m.quando, ...(m.naoConfirmada && { naoConfirmada: true }), ...(m.hino && { hino: m.hino }), ...(m.url && { url: m.url }), ...(m.cifraClub && { cifraClub: true }), ...(m.internet && { internet: true }) }]);
}
/** Toda música encontrada entra no histórico na hora. provisoria: achada pelo canto, sem ninguém confirmar. */
function incluir(m, provisoria = false) {
  const ja = musicas.find((x) => x.id === m.id);
  if (ja) { if (provisoria && ja.naoConfirmada && !ja.provisoria) { ja.provisoria = true; atualizarLista(); } return ja; }
  const nova = { ...preparar(m), provisoria, naoConfirmada: provisoria, quando: Date.now() };
  gravar(nova); musicas = [...musicas, nova]; atualizarLista();
  return nova;
}
function tirarDoHistorico(id) {
  salvarNet(daInternet().filter((x) => x.id !== id));
  const c = correcoes(); delete c[id]; guarda.por('correcoes', JSON.stringify(c));
  musicas = musicas.filter((m) => m.id !== id); atualizarLista();
}
/** Ao sair da cifra, as não confirmadas deixam de valer para o reconhecimento; continuam no histórico. */
function esquecerProvisorias() {
  const l = musicas.filter((m) => m.provisoria); if (!l.length) return;
  l.forEach((m) => { m.provisoria = false; }); atualizarLista();
}
/** Ficou um tempo na tela sem ser recusada, ou foi escolhida por quem canta: era ela. */
function confirmar(m) { m.provisoria = m.naoConfirmada = false; gravar(m); listar(); }

/* ---------- cifra ---------- */
function desenhar() {
  const { musica: m, passos } = aberta;
  const novo = m.tomOriginal && { tonica: mod(m.tomOriginal.tonica + passos), modo: m.tomOriginal.modo };
  const bemol = novo ? usaBemol(novo) : false;
  $('c-tom').textContent = novo ? nomeTom(novo) : '–';
  const chave = novo ? nomeTom(novo) : ''; if (aberta.tomPainel !== chave) { aberta.tomPainel = chave; painel.tom(novo); painel.escolhido(novo || null); }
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
          const vago = prox && !txt.slice(ini, prox.pos).trim(); // só espaços, que são estreitos: introdução, solo
          if (prox && (vago || prox.pos - ini < nome.length + 2)) s.style.minWidth = nome.length * 0.62 + (vago ? 0.8 : 0.35) + 'em';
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
  marcar(false);
}
$('c-original').onclick = () => abrirRaspada({ title: aberta.musica.titulo, artist: aberta.musica.artista, url: aberta.musica.url });
const CERTO_SEM_MUSICA = { certeza: 0.99 }; // sem os acordes, maior e relativo menor se confundem: exige mais
/** pronto: { rastreador, e } quando o tom já foi confirmado antes de abrir. */
function abrir(m, posicao = null, pronto = null, sozinha = false) {
  pendente = null; escolhida = null; mostrarEscolha();
  aberta = { musica: m, seguidor: new Seguidor(m.palavras, posicao ?? 0, seg()), passos: 0, auto: true, seguir: true, vigia: new VigiaTom(m.tomOriginal && !(m.internet && !m.original) ? {} : CERTO_SEM_MUSICA), rastreador: pronto?.rastreador || novoRastreador(m), ajustado: !!pronto, sozinha, ouvidas: new Map(), sugeridas: new Set(), blocos: 0, comVoz: 0, avancou: performance.now(), comecou: posicao !== null };
  if (pronto) { aberta.vigia.partir(pronto.e); aberta.passos = passosPara(pronto.e.tonica); }
  if (tomEscolhido) { // usado uma vez só: a próxima música pode ser em outro tom
    if (m.tomOriginal) { aberta.passos = passosPara(tonicaPara(tomEscolhido, m.tomOriginal)); aberta.auto = false; aberta.ajustado = true; }
    tomEscolhido = null; painel.escolhido(null); mostrarEscolhido();
  }
  $('c-titulo').textContent = m.titulo; $('c-artista').textContent = m.artista;
  $('c-auto').setAttribute('aria-pressed', String(aberta.auto));
  $('alerta').hidden = true;
  $('nao-e').hidden = !sozinha; aberta.abriu = performance.now();
  $('corrigir').hidden = !!m.minha;
  $('c-achar').hidden = NATIVO || !m.internet || !!m.cifraClub; $('c-original').hidden = NATIVO || !m.cifraClub; verTons(!m.tomOriginal);
  $('c-fonte').hidden = !!m.minha; $('c-origem').textContent = m.cifraClub ? 'Fonte: Cifra Club (cifraclub.com.br) — uso educacional' : 'Letra: LRCLIB (lrclib.net). Acordes deduzidos pelo aplicativo.';
  $('c-link').hidden = !m.url; if (m.url) $('c-link').href = m.url;
  $('retomar').hidden = true;
  if (doHistorico(m)) { m.quando = Date.now(); if (sozinha) { gravar(m); listar(); } else confirmar(m); }
  mostrar('cifra'); desenhar(); marcar(posicao !== null); avisar(); acordada();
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
  if (rolar && atual && aberta.seguir && telaAtual === 'cifra') {
    rolandoAte = performance.now() + 900;
    const y = atual.getBoundingClientRect().top + scrollY - (innerHeight - $('painel').offsetHeight) * 0.42;
    scrollTo({ top: y, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}
function soltar() { if (telaAtual === 'cifra' && aberta?.comecou && ouvido.ligado && performance.now() > rolandoAte) { aberta.seguir = false; $('retomar').hidden = false; } }
addEventListener('touchmove', () => { rolandoAte = 0; soltar(); }, { passive: true });
addEventListener('wheel', () => { rolandoAte = 0; soltar(); }, { passive: true });
$('retomar').onclick = () => { aberta.seguir = true; marcar(true); };
$('voltar').onclick = $('cancelar').onclick = $('m-voltar').onclick = () => history.back();
$('nao-e').onclick = () => { const m = aberta.musica; recusadas.add(m.id); if (m.naoConfirmada) tirarDoHistorico(m.id); history.back(); };
addEventListener('popstate', () => {
  if (telaAtual === 'enviar') return mostrar('repertorio');
  if (telaAtual === 'musica') { raspada = null; mostrar('cifra'); telaAntes = voltaDaCifra; return; }
  if (telaAtual !== 'cifra') return;
  aberta = null; esquecerProvisorias(); ouvido.esquecerLetra(); recomecar(); mostrar(telaAntes === 'enviar' || telaAntes === 'cifra' ? 'ouvir' : telaAntes);
});
document.querySelectorAll('[data-passo]').forEach((b) => { b.onclick = () => {
  if (!aberta.musica.tomOriginal) return verTons(true); // ainda sem tom: primeiro escolhe qual é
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
  if (!ouvido.ligado && !o) t = 'Esta música veio só com a letra. Escolha o tom abaixo ou toque no microfone para eu descobrir.';
  else if (!ouvido.ligado) t = 'Toque no microfone para a cifra acompanhar o canto.';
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
const painel = criarPainel($('painel'), { ler: guarda.ler, por: guarda.por, aoEscolherTom: (t) => escolherTom(t) });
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
    // Este reconhecedor só conhece as palavras da lista. Havendo a transcrição livre, a tela mostra ela.
    if (!podeProcurar) $('ouvido').textContent = '“' + ouvidas.filter((p) => p !== DESCONHECIDA).slice(-9).join(' ') + '”';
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
    if (escolhida) return; // a música já é conhecida: não procura outra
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
  const e = !aberta && (tomEscolhido ? { ...tomEscolhido, altura: tomEscolhido.tonica } : livre.certo);
  if (!e || !m.internet) return abrir(m, posicao, null, true);
  m.tomOriginal = { tonica: e.tonica, modo: e.modo }; m.tom = nomeTom(m.tomOriginal);
  const rastreador = novoRastreador(m); historico.slice(-60).forEach((x) => rastreador.ouvir(x));
  abrir(m, posicao, { rastreador, e }, true);
}
/* Música escolhida antes de cantar: o app só precisa descobrir o tom. */
let escolhida = null;
function escolher(m) {
  if (tomEscolhido) { mostrar('ouvir'); return abrir(m); } // já sabe a música e o tom
  escolhida = m; mostrar('ouvir'); mostrarEscolha();
  if (ouvido.ligado) { recomecar(); esperarTom(m); } else $('detalhe').textContent = 'Toque em Ouvir e cante para eu descobrir o tom';
}
function mostrarEscolha() { $('escolhida').hidden = !escolhida; $('es-titulo').textContent = escolhida?.titulo || ''; $('ouvido').hidden = !!escolhida; }
/** Com cifra, confere o canto com os acordes dela. Só com a letra, vale o tom ouvido na tela Ouvir. */
function esperarTom(m) {
  if (m.tomOriginal) pendente = { musica: m, escolhida: true, rastreador: novoRastreador(m), confirma: new Confirmador(), seguidor: new Seguidor(m.palavras, 0, seg()) };
}
$('es-abrir').onclick = () => abrir(escolhida, ouvido.ligado ? pendente?.seguidor.posicao ?? 0 : null);
$('es-tirar').onclick = () => { escolhida = null; mostrarEscolha(); if (ouvido.ligado) recomecar(); else mostrarEscolhido(); };

/** Música reconhecida: com cifra, espera o tom ficar certo para abrir já no tom de quem canta. */
function abrirAchada({ id, posicao }) {
  const m = musicas.find((x) => x.id === id);
  if (pendente?.musica.id === id) return;
  if (!m.tomOriginal) { $('candidatas').replaceChildren(); return abrirSemCifra(m, posicao); }
  if (tomEscolhido && !aberta) return abrir(m, posicao, null, true);
  const r = novoRastreador(m), confirma = new Confirmador(), b = aberta ? historico.slice(-40) : historico;
  b.forEach((x, i) => confirma.ouvir(r.ouvir(x), seg() - (b.length - i) / 2)); // aproveita tudo o que já foi cantado
  pendente = { musica: m, rastreador: r, confirma, seguidor: new Seguidor(m.palavras, posicao, seg()) };
  if (!aberta) $('candidatas').replaceChildren(item(m, () => { const p = pendente; abrir(m, p?.seguidor.posicao ?? posicao); }));
}

const diario = window.diarioTom = [];
function seguirCifra(bloco, som, agora) {
  const m = aberta.musica, v = aberta.vigia, d = ouvido.detector;
  if (m.naoConfirmada && agora - aberta.abriu > 45000) confirmar(m);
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
let podeProcurar = false, canto = '';
/** Tocar no texto ouvido leva para a busca, já preenchida, para corrigir uma palavra. */
$('ouvido').onclick = () => { if (!canto) return; mostrar('repertorio'); $('busca').value = canto; $('busca').dispatchEvent(new Event('input')); $('cc-buscar').click(); };
transcritor?.disponivel().then((r) => { podeProcurar = r.sim; }).catch(() => {});
async function procurar(agora) {
  if (!podeProcurar || busca.ativa || pendente || escolhida || aberta || telaAtual !== 'ouvir' || ouvido.guardado < (busca.suspeita ? 8 : 12) * 16000 || agora - busca.quando < (busca.suspeita ? 2500 : 5000) || !ouvido.detector.cantando()) return;
  const b = busca; b.ativa = true; // recomecar() troca o objeto: resultado atrasado é descartado
  const vale = () => b === busca && ouvido.ligado && !pendente && !escolhida && !aberta && telaAtual === 'ouvir';
  try {
    $('voz').textContent = 'Procurando a música…';
    const t0 = performance.now(), audio = ouvido.trecho();
    let { texto } = await transcritor.transcrever({ audio, ritmo: 3, idioma: 'pt-BR' });
    if (vale() && palavras(texto).length < 10 && b.vezes % 2 === 0) { // quase nada em português: talvez seja inglês
      const en = await transcritor.transcrever({ audio, ritmo: 3, idioma: 'en-US' });
      if (palavras(en.texto).length > 1.3 * palavras(texto).length) texto = en.texto;
    }
    if (!vale()) return;
    if (!texto) { b.vezes++; return; }
    canto = texto; $('ouvido').textContent = '“' + texto.split(/\s+/).slice(-9).join(' ') + '”';
    const ouvidas = palavras(texto), avanco = () => Math.round((performance.now() - t0) / 1000);
    const daLista = musicas.filter((m) => !recusadas.has(m.id)).map((m) => ({ id: m.id, ...comparar(ouvidas, m.palavras) })).sort((x, y) => y.pontos - x.pontos)[0];
    // Dois ouvidos independentes concordando valem mais: aí basta um trecho menor.
    const doisConcordam = daLista?.id === b.suspeita && daLista.fortes >= 2 && daLista.pontos >= 2.5;
    if (daLista && (doisConcordam || (daLista.fortes >= 3 && daLista.certas >= 5 && daLista.pontos >= 3.5))) return abrirAchada(daLista);
    const h = await hinario(), hinoOuvido = h.cantado(ouvidas); if (!vale()) return; // sem internet: a letra dos hinos está no aplicativo
    if (hinoOuvido && !recusadas.has(hinoOuvido.musica.id)) { const m = incluir(hinoOuvido.musica, true); return abrirAchada({ id: m.id, posicao: Math.min(m.palavras.length - 1, hinoOuvido.posicao + avanco()) }); }
    const reserva = descobrir(texto, b.memoria).catch(() => ({ certa: null })); // LRCLIB: letra sem cifra, só se o Cifra Club não tiver
    const cc = await descobrirNoCifraClub(texto).catch((e) => ({ sugestoes: [], falha: e.message }));
    if (!vale()) return;
    // Prova forte, ou a mesma música provável em dois trechos seguidos do canto.
    const achada = cc.certa || (cc.provavel && cc.provavel.url === b.provavel ? cc.provavel : null); b.provavel = cc.provavel?.url;
    const nova = achada && (h.pronto(achada) || paraOApp(achada));
    if (nova && !recusadas.has(nova.id)) { const m = incluir(nova, true); return abrirAchada({ id: m.id, posicao: Math.min(m.palavras.length - 1, comparar(ouvidas, m.palavras).posicao + avanco()) }); }
    const { certa } = await reserva;
    if (!vale()) return;
    if (certa && !recusadas.has(certa.musica.id)) { const m = incluir(certa.musica, true); return abrirSemCifra(m, Math.min(m.palavras.length - 1, certa.posicao + avanco())); }
    const sugestoes = [cc.provavel, ...cc.sugestoes].filter((m, i, l) => m && l.findIndex((x) => x?.title === m.title && x.artist === m.artist) === i && !(m.url && recusadas.has(idDaPagina(m.url)))).slice(0, 3);
    if (sugestoes.length) {
      const p = document.createElement('p'); p.className = 'pergunta'; p.textContent = 'É uma destas? Toque para abrir';
      $('candidatas').className = 'varias';
      $('candidatas').replaceChildren(p, ...sugestoes.map((m) => item({ titulo: m.title, artista: m.artist }, () => trazer(m, p))));
    }
    if (cc.falha && !sugestoes.length) { const p = document.createElement('p'); p.className = 'pergunta'; p.setAttribute('role', 'status'); p.textContent = cc.falha; $('candidatas').replaceChildren(p); }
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
    if (p.confirma.ouvir(e, agora / 1000)) { $('candidatas').replaceChildren(); abrir(p.musica, p.seguidor.posicao, { rastreador: p.rastreador, e }, !p.escolhida); return; }
  }
  if (aberta) return seguirCifra(bloco, som, agora);
  const certo = livre.confirma.ouvir(livre.rastreador.ouvir(bloco), agora / 1000);
  if (certo) livre.certo = certo;
  if (certo && escolhida && !pendente) { const m = escolhida; abrirSemCifra(m, 0); $('nao-e').hidden = true; return; }
  const g = livre.certo;
  if (tomEscolhido) { mostrarEscolhido(); return void procurar(agora); }
  mostrarPalpite((pendente || livre).rastreador, g, agora);
  $('detalhe').textContent = escolhida ? 'Continue cantando: descobrindo o seu tom…' : pendente ? 'Achei a música. Confirmando o seu tom…'
    : g && confirmado(g) ? `${NOTAS[g.tonica]} ${g.modo}` + (Math.abs(g.cents) >= 15 ? `, ${Math.abs(g.cents)} cents ${g.cents > 0 ? 'acima' : 'abaixo'} do diapasão` : '')
      : palpite.relativos ? palpite.relativos
      : livre.rastreador.cantado > 1 ? 'Palpite de tom, continue cantando' : 'Ouvindo…';
  procurar(agora);
}, 500);

async function alternar() {
  if (ouvido.ligado) { recusadas.clear(); ouvido.desligar(); barras.desligar(); $('voz').textContent = ''; }
  else {
    try { recomecar(); if (escolhida) esperarTom(escolhida); await ouvido.ligar(reconheciveis()); barras.ligar(ouvido.analisador); $('tom').textContent = '…'; $('tom').classList.add('vago'); }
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
  if (tomEscolhido) mostrarEscolhido();
  else if (escolhida && !l) $('detalhe').textContent = 'Toque em Ouvir e cante para eu descobrir o tom';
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
  $('e-tela').textContent = corrigir ? 'Corrigir acordes' : m ? 'Editar música' : NATIVO ? 'Adicionar música' : 'Enviar música';
  $('apagar').hidden = corrigir ? !m.original : !m; $('apagar').textContent = corrigir ? 'Voltar aos acordes originais' : 'Apagar música';
  $('e-ajuda').hidden = !corrigir; f.elements.direito.required = !corrigir && !NATIVO; f.elements.direito.closest('label').hidden = corrigir || NATIVO;
  for (const k of ['titulo', 'artista']) f.elements[k].closest('label').hidden = corrigir;
  f.querySelector('.principal').textContent = corrigir || NATIVO ? 'Salvar neste celular' : 'Publicar';
  if (m) for (const k of ['titulo', 'artista', 'tom', 'cifra']) f.elements[k].value = m[k];
  mostrar('enviar');
}
if (NATIVO) $('nova').textContent = 'Adicionar música';
$('nova').onclick = () => formulario();
$('corrigir').onclick = () => { const m = aberta.musica; if (m.naoConfirmada) confirmar(m); aberta = null; formulario(m, true); };
f.onsubmit = async (ev) => {
  ev.preventDefault();
  const d = Object.fromEntries(['titulo', 'artista', 'tom', 'cifra'].map((k) => [k, f.elements[k].value]));
  const guardarAqui = () => salvarLocais([...locais().filter((x) => x.id !== editando?.id), { ...d, id: editando?.id || 'local-' + Date.now(), local: true }]);
  try {
    if (editando?.corrigir) {
      if (d.tom && !lerTom(d.tom)) throw new Error('Tom inválido. Use, por exemplo, G, Bb ou F#m.');
      if (!lerCifra(d.cifra).some((l) => palavras(l.texto).length)) throw new Error('A letra não pode ficar vazia.');
      guarda.por('correcoes', JSON.stringify({ ...correcoes(), [editando.id]: { cifra: d.cifra, tom: d.tom } }));
    } else if (NATIVO || editando?.local) {
      if (d.tom && !lerTom(d.tom)) throw new Error('Tom inválido. Use, por exemplo, G, Bb ou F#m.');
      if (lerCifra(d.cifra).flatMap((l) => palavras(l.texto)).length < 8) throw new Error('Cole a letra completa: o app reconhece a música por ela.');
      guardarAqui();
    }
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
  if (!confirm(`Apagar “${editando.titulo}”${editando.local ? '' : ' para todos os usuários'}?`)) return;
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
