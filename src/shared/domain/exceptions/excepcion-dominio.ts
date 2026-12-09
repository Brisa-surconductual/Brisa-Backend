import type { TipoErrorDominio } from './tipo-error-dominio';

export abstract class ExcepcionDominio extends Error {
  abstract readonly tipo: TipoErrorDominio;

  constructor(
    mensaje: string,
    readonly codigo?: string,
    readonly detalles?: unknown,
    opciones?: ErrorOptions,
  ) {
    super(mensaje, opciones);
    this.name = new.target.name;
  }

  conCausa(cause: unknown): this {
    if (this.cause === undefined) {
      Object.defineProperty(this, 'cause', {
        value: cause,
        configurable: true,
        writable: true,
      });
    }
    return this;
  }
}
