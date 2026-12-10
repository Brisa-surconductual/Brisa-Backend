import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class RecursoContenidoActivoException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'No se puede modificar un recurso de un cronograma activo.',
      'RECURSO_CONTENIDO_ACTIVO',
    );
  }
}
