import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ContenidoNoProgramadoException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'Solo se puede reprogramar la disponibilidad de contenido en estado PROGRAMADO.',
      'CONTENIDO_NO_PROGRAMADO',
    );
  }
}
