import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ContenidoUnicaUnidadTemporalException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'Un contenido no puede estar asociado a más de una unidad temporal dentro del mismo cronograma.',
      'CONTENIDO_UNICA_UNIDAD_TEMPORAL',
    );
  }
}
