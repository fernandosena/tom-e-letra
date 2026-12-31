// Um único microfone alimenta ao mesmo tempo o detector de tom e o reconhecedor de letra.
import { DetectorTom, Reamostrador, notaAtual, TAXA } from './lib/tom.js';
import { frasesGramatica, lerVoz, DESCONHECIDA } from './lib/letra.js';

export class Ouvido {
  constructor({ aoMedir, aoOuvir, aoMudarVoz }) {
    Object.assign(this, { aoMedir, aoOuvir, aoMudarVoz });
    this.detector = new DetectorTom();
    this.fixas = []; this.parcial = [];
    this.gravado = []; this.guardado = 0; // últimos 15 s, só na memória
    this.ligado = false;
  }
  async ligar(musicas) {
    // Os filtros de chamada do celular apagam instrumentos e notas longas: desligados.
    this.fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    try {
      this.ctx = new AudioContext();
      await this.ctx.resume();
      await this.ctx.audioWorklet.addModule('captura.worklet.js');
      const reamostra = new Reamostrador(this.ctx.sampleRate);
      const no = new AudioWorkletNode(this.ctx, 'captura', { numberOfOutputs: 0 });
      this.recente = new Float32Array(2048);
      no.port.onmessage = (e) => this._audio(reamostra.processar(e.data));
      const fonte = this.ctx.createMediaStreamSource(this.fluxo);
      fonte.connect(no);
      this.analisador = new AnalyserNode(this.ctx, { fftSize: 2048, smoothingTimeConstant: 0.5, minDecibels: -95, maxDecibels: -20 });
      fonte.connect(this.analisador);
    } catch (e) { this.desligar(); throw e; }
    this.detector.reiniciar();
    this.fixas = []; this.parcial = [];
    this.gravado = []; this.guardado = 0;
    this.ligado = true;
    this.prepararVoz(musicas);
  }
  desligar() {
    this.ligado = false;
    this.fluxo?.getTracks().forEach((t) => t.stop());
    this.ctx?.close();
    this.ctx = this.fluxo = null;
  }
  /** Últimos segundos em PCM 16 bits (base64), com o volume ajustado, para o reconhecedor do Android. */
  trecho() {
    const x = new Float32Array(this.guardado); let p = 0;
    for (const g of this.gravado) { x.set(g, p); p += g.length; }
    let e = 0; for (const v of x) e += v * v;
    const ganho = Math.min(20, 0.1 / (Math.sqrt(e / (x.length || 1)) || 1));
    const b = new Uint8Array(Int16Array.from(x, (v) => Math.max(-1, Math.min(1, v * ganho)) * 32767).buffer);
    let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  }
  esquecerLetra() { this.fixas = []; this.parcial = []; }
  _audio(x) {
    if (!this.ligado || !x.length) return;
    this.detector.processar(x);
    this.gravado.push(x); this.guardado += x.length;
    while (this.guardado - this.gravado[0].length > 15 * TAXA) this.guardado -= this.gravado.shift().length;
    this.recente.copyWithin(0, x.length);
    this.recente.set(x.subarray(-this.recente.length), Math.max(0, this.recente.length - x.length));
    this.rec?.acceptWaveformFloat(x.slice(), TAXA);
    this.aoMedir({ nota: notaAtual(this.recente) });
  }
  async prepararVoz(musicas) {
    const vez = this.vez = (this.vez || 0) + 1;
    try {
      this.aoMudarVoz('carregando');
      this.modelo ??= Vosk.createModel(new URL('vendor/modelo-pt.bin', location.href).href, -2);
      const modelo = await this.modelo;
      if (vez !== this.vez) return;
      this.rec?.remove();
      // Dizer ao reconhecedor quais frases existem no repertório é o que o faz acertar
      // canto com instrumentos. Com repertório enorme, volta ao vocabulário geral.
      const frases = frasesGramatica(musicas.map((m) => m.linhas.filter((l) => l.tipo === 'letra').map((l) => l.texto)));
      const rec = frases.length && frases.length <= 4000
        ? new modelo.KaldiRecognizer(TAXA, JSON.stringify([...frases, '[unk]'])) : new modelo.KaldiRecognizer(TAXA);
      rec.on('partialresult', (m) => {
        if (rec !== this.rec) return;
        this.parcial = lerVoz(m.result.partial);
        this._emitir();
      });
      rec.on('result', (m) => {
        if (rec !== this.rec) return;
        this.fixas = [...this.fixas, ...lerVoz(m.result.text)].slice(-40);
        this.parcial = [];
        this._emitir();
      });
      this.rec = rec;
      this.aoMudarVoz('pronta');
    } catch (e) {
      console.error(e);
      this.modelo = null;
      this.aoMudarVoz('falhou');
    }
  }
  _emitir() {
    const t = [...this.fixas, ...this.parcial], k = t.join(' ');
    if (!t.some((p) => p !== DESCONHECIDA) || k === this.ultimo) return;
    this.ultimo = k;
    this.aoOuvir(t);
  }
}
