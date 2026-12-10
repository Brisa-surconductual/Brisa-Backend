import { ExcepcionDominio } from './excepcion-dominio';

export abstract class ExcepcionInfraestructura extends ExcepcionDominio {
  abstract readonly tipo: 'FALLO_INTERNO' | 'NO_DISPONIBLE';
  declare readonly cause: unknown;

  constructor(
    mensaje: string,
    codigo: string,
    cause: unknown,
    detalles?: unknown,
  ) {
    super(mensaje, codigo, detalles, { cause });
  }
}
