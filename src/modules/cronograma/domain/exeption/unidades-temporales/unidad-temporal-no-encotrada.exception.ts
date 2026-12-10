import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class UnidadTemporalNoEncontradaException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super('Unidad Temporal No encontrada', 'UNIDAD_TEMPORAL_NO_ENCONTRADA');
  }
}
