import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** El cursor de paginación de la bitácora no es un UUID (RF-123). */
export class CursorBitacoraInvalidoException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super('El cursor debe ser un UUID.', 'CURSOR_BITACORA_INVALIDO');
  }
}
