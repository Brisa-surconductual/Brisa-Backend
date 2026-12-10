import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class SolapamientoUnidadTemporalException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'Esta unidad temporal se solapa con otra unidad temporal existente en el cronograma',
      'SOLAPAMIENTO_UNIDAD_TEMPORAL',
    );
  }
}
