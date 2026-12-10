import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class EventoContenidoDuplicadoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'El evento ya ha sido generado para este cambio de estado.',
      'EVENTO_CONTENIDO_DUPLICADO',
    );
  }
}
