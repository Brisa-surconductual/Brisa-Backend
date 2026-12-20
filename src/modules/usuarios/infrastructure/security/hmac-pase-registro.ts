import { createHmac, timingSafeEqual } from 'node:crypto';
import { PaseRegistroPort } from '../../application/ports/pase-registro.port';

const VIGENCIA_MS = 60 * 60_000;

/** Pase sin estado: `vencimiento.firma`, ligado al correo por la firma. */
export class HmacPaseRegistro implements PaseRegistroPort {
  constructor(
    private readonly secreto: string,
    private readonly ahora: () => number = Date.now,
  ) {}

  emitir(correo: string): string {
    const vence = this.ahora() + VIGENCIA_MS;
    return `${vence}.${this.firmar(correo, vence)}`;
  }

  esValido(pase: string | undefined, correo: string): boolean {
    const [vence, firma, sobra] = (pase ?? '').split('.');
    if (!vence || !firma || sobra !== undefined) return false;
    const esperada = Buffer.from(this.firmar(correo, Number(vence)));
    const recibida = Buffer.from(firma);
    return (
      recibida.length === esperada.length &&
      timingSafeEqual(recibida, esperada) &&
      this.ahora() < Number(vence)
    );
  }

  private firmar(correo: string, vence: number): string {
    return createHmac('sha256', this.secreto)
      .update(`brisa:rf01:pase:${correo.trim().toLowerCase()}:${vence}`)
      .digest('base64url');
  }
}
