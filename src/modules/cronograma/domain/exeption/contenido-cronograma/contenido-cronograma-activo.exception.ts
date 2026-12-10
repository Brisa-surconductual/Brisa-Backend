import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ContenidoCronogramaActivoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'No se puede modificar un contenido asociado a un cronograma activo.',
      'CONTENIDO_CRONOGRAMA_ACTIVO',
    );
  }
}
