const circ = (d) => ((d % 12) + 18) % 12 - 6; // diferença entre alturas, de -6 a 6 semitons

/** Só confirma um tom depois de certeza alta e contínua. Antes disso, devolve null. */
export class Confirmador {
  constructor(certeza = 0.97, espera = 2, canto = 6) { Object.assign(this, { certeza, espera, canto, chave: null, desde: 0 }); }
  ouvir(e, agora) {
    const chave = e.confianca >= this.certeza ? e.tonica + e.modo : null;
    if (chave === null || chave !== this.chave) { this.chave = chave; this.desde = agora; return null; }
    return agora - this.desde >= this.espera && e.cantado >= this.canto ? e : null;
  }
}

/**
 * Decide o que fazer com o tom ouvido. A cifra recebe o tom uma única vez, quando ele é
 * confirmado; depois nada muda sem pedir. E só avisa se houve um salto: quem canta sem
 * instrumento desce ou sobe aos poucos, e isso é desafinação, não troca de tom.
 */
export class VigiaTom {
  constructor(inicio = {}) { this.op = inicio; this.reiniciar(); }
  reiniciar() { this.aceito = this.candidato = this.avisando = this.recusado = null; this.desde = this.ref = 0; this.inicio = new Confirmador(this.op.certeza, this.op.espera, this.op.canto); }
  /** e: { tonica, altura, confianca, ... } do RastreadorTom → 'adotar' | 'avisar' | 'retirar' | null */
  ouvir(e, agora) {
    if (this.aceito === null) {
      if (!this.inicio.ouvir(e, agora)) return null;
      this.aceito = e.tonica; this.ref = e.altura; return 'adotar';
    }
    if (e.confianca < VigiaTom.CERTEZA) return null; // na dúvida, não recomeça a contagem
    const salto = circ(e.altura - this.ref);
    if (Math.abs(salto) < VigiaTom.SALTO || e.tonica === this.aceito) {
      this.candidato = this.recusado = null;
      this.ref += (Math.abs(salto) < VigiaTom.SALTO ? 0.2 : 1) * salto; // acompanha a desafinação
      if (this.avisando === null) return null;
      this.avisando = null; return 'retirar';
    }
    if (this.candidato !== e.tonica) { this.candidato = e.tonica; this.desde = agora; }
    if (agora - this.desde < VigiaTom.ESPERA || e.tonica === this.recusado || e.tonica === this.avisando) return null;
    this.avisando = e.tonica; this.nova = e.altura; return 'avisar';
  }
  /** Começa com o tom já confirmado antes de abrir a cifra. */
  partir(e) { this.aceito = e.tonica; this.ref = e.altura; }
  aceitar() { this.aceito = this.avisando; this.ref = this.nova; this.avisando = this.candidato = null; return this.aceito; }
  recusar() { this.recusado = this.avisando; this.avisando = null; }
}
Object.assign(VigiaTom, { CERTEZA: 0.95, ESPERA: 3, SALTO: 0.55 });
