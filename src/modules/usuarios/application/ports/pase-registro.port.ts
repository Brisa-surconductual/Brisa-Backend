/** Comprobante de que un correo superó el captcha del primer paso (RF-01). */
export abstract class PaseRegistroPort {
  abstract emitir(correo: string): string;
  abstract esValido(pase: string | undefined, correo: string): boolean;
}
