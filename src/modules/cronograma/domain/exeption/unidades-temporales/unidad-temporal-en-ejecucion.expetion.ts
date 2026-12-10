import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class unidadTemporalEnEjecucionException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'No se puede actualizar la unidad temporal porque ya se encuentra en ejecución ',
      'UNIDAD_TEMPORAL_EN_EJECUCION',
    );
  }
}
