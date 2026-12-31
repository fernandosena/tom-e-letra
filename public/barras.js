// Barras que vibram com o som: graves no centro, agudos nas pontas.
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
export function criarBarras(telas) {
  let analisador = null, dados = null, taxa = 48000, pico = 60, valores = [], quadro = 0;
  function desenhar() {
    for (const { el, n } of telas) {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w) continue; // tela escondida
      const d = Math.min(3, devicePixelRatio || 1);
      if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); }
      const g = el.getContext('2d'), total = n * 2 - 1, passo = w / total, larg = passo * 0.56;
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
      g.fillStyle = getComputedStyle(el).color;
      for (let i = 0; i < total; i++) {
        const k = Math.abs(i - n + 1) / (n - 1);                    // 0 no centro, 1 na ponta
        const v = valores[Math.round(k * (valores.length - 1))] || 0;
        const alt = Math.max(larg, v * h * (1 - 0.35 * k * k));
        g.globalAlpha = analisador ? 1 - 0.45 * k : 0.4;
        g.beginPath(); g.roundRect(i * passo + (passo - larg) / 2, (h - alt) / 2, larg, alt, larg / 2); g.fill();
      }
    }
  }
  function medir() {
    analisador.getByteFrequencyData(dados);
    const n = 20, novo = [];
    let topo = 0;
    for (let i = 0; i < n; i++) {                                    // faixas em escala musical, 90 Hz a 5 kHz
      const de = 90 * 55 ** (i / n), ate = 90 * 55 ** ((i + 1) / n), q = dados.length / (taxa / 2);
      let m = 0;
      for (let k = Math.floor(de * q); k <= Math.ceil(ate * q); k++) m = Math.max(m, dados[k] || 0);
      novo.push(m); topo = Math.max(topo, m);
    }
    pico = Math.max(90, topo, pico * 0.995);                         // ajusta sozinho a som baixo ou alto
    valores = novo.map((m, i) => {
      const alvo = Math.max(0, m / pico - 0.25) / 0.75, ant = valores[i] || 0;
      return ant + (alvo ** 1.4 - ant) * (alvo > ant ? 0.6 : 0.2);
    });
  }
  let ultimo = 0;
  function rodar(t) {
    if (!analisador) return;
    quadro = requestAnimationFrame(rodar);
    if (calmo.matches && t - ultimo < 200) return;
    ultimo = t; medir(); desenhar();
  }
  addEventListener('resize', desenhar);
  return {
    ligar(no) { analisador = no; taxa = no.context.sampleRate; dados = new Uint8Array(no.frequencyBinCount); pico = 60; cancelAnimationFrame(quadro); quadro = requestAnimationFrame(rodar); },
    desligar() { analisador = null; cancelAnimationFrame(quadro); valores = []; desenhar(); },
    desenhar,
  };
}
