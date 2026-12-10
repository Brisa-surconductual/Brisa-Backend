import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class RecursoNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super('El recurso de contenido no existe.', 'RECURSO_NO_ENCONTRADO');
  }
}
