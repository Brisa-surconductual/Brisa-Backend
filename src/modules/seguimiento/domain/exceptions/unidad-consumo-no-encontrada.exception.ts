import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class UnidadConsumoNoEncontradaException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO';

  constructor() {
    super(
      'La unidad temporal no existe en tu cronograma.',
      'UNIDAD_TEMPORAL_NO_ENCONTRADA',
    );
  }
}
