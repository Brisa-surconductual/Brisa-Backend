import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class OrigenRegistroCompletadoNoAutorizadoException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO';

  constructor() {
    super(
      'Origen del evento de registro no autorizado.',
      'ORIGEN_REGISTRO_NO_AUTORIZADO',
    );
  }
}
