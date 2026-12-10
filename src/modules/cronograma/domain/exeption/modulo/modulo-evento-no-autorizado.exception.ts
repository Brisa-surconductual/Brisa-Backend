import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ModuloEventoNoAutorizadoException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'El módulo no está autorizado para consumir este tipo de eventos.',
      'MODULO_EVENTO_NO_AUTORIZADO',
    );
  }
}
