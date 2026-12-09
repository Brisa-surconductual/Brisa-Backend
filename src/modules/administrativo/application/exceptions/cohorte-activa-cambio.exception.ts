import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** La cohorte activa cambió mientras se armaba el panel (RF-140). */
export class CohorteActivaCambioException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'La cohorte activa cambió durante la consulta. Intente nuevamente.',
      'COHORTE_ACTIVA_CAMBIO',
    );
  }
}
