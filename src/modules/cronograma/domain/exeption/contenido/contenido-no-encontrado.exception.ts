import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ContenidoNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super('El contenido psicoeducativo no existe.', 'CONTENIDO_NO_ENCONTRADO');
  }
}
