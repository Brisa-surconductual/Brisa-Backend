import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class unidadTemporalConContenidoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      `La unidad temporal tiene contenidos asociados y no puede ser eliminada.`,
      'UNIDAD_TEMPORAL_CON_CONTENIDO',
    );
  }
}
