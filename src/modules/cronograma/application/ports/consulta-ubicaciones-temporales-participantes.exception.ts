import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class ConsultaUbicacionesTemporalesParticipantesException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible consultar la ubicación temporal de los participantes en este momento. Intente nuevamente más tarde.',
      'CONSULTA_UBICACIONES_TEMPORALES_PARTICIPANTES',
      cause,
    );
  }
}
