import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ListaRecursosReordenamientoInvalidaException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'La lista debe contener todos y únicamente los recursos del contenido.',
      'LISTA_RECURSOS_REORDENAMIENTO_INVALIDA',
    );
  }
}
