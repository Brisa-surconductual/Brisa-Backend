import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class unidadTemporalFinalizadaException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'No se puede modificar la unidad temporal porque ya se encuentra finalizada o activa. Por favor, verifique las fechas de inicio y fin de la unidad temporal antes de intentar modificarla.',
      'UNIDAD_TEMPORAL_FINALIZADA',
    );
  }
}
