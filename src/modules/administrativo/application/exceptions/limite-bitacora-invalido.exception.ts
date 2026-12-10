import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** El límite de paginación de la bitácora está fuera de rango (RF-123). */
export class LimiteBitacoraInvalidoException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super('El límite debe estar entre 1 y 100.', 'LIMITE_BITACORA_INVALIDO');
  }
}
