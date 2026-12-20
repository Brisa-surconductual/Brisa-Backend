import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class PaseRegistroInvalidoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'La verificación venció. Vuelva a iniciar el registro.',
      'PASE_REGISTRO_INVALIDO',
    );
  }
}
