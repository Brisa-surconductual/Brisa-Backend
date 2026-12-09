import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ContenidoCronogramaContenidoNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super(
      'Asociasion de contenido con la unidad temporal no encontrado',
      'CONTENIDO_CRONOGRAMA_CONTENIDO_NO_ENCONTRADO',
    );
  }
}
