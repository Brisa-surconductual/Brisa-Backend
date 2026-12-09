import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ContenidoNoAsociadoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super(
      'El contenido no está asociado a una unidad temporal del cronograma.',
      'CONTENIDO_NO_ASOCIADO',
    );
  }
}
