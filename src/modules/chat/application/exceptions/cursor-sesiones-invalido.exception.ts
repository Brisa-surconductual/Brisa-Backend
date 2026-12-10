import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** RF-38 (M-8): el cursor no lo generó este servicio o está alterado. */
export class CursorSesionesInvalidoException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super('El cursor de paginación no es válido.', 'PARAMETRO_INVALIDO');
  }
}
