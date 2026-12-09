import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

/** La acción no pudo conservarse en la bitácora de auditoría (RF-123). */
export class RegistroAuditoriaException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible registrar la acción en la bitácora de auditoría.',
      'ERROR_REGISTRO_AUDITORIA',
      cause,
    );
  }
}
