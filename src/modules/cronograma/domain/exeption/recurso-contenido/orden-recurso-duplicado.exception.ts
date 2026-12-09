import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class OrdenRecursoDuplicadoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'El orden del bloque ya está asignado dentro del contenido.',
      'ORDEN_RECURSO_DUPLICADO',
    );
  }
}
