import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** Un dato de M-06 incumple una regla que la entidad comprueba por sí sola. */
export class ReglaGamificacionException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE';

  constructor(codigo: string, mensaje: string) {
    super(mensaje, codigo);
  }
}
