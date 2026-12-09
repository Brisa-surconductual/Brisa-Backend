import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class UnidadTemporalNoPerteneceACronogramaException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'La unidad temporal especificada no pertenece al cronograma indicado.',
      'UNIDAD_TEMPORAL_NO_PERTENECE_ACRONOGRAMA',
      undefined,
    );
  }
}
