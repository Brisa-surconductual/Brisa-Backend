import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class CodigoRecuperacionInvalidoException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'El código de recuperación no es válido o ha expirado.',
      'CODIGO_RECUPERACION_INVALIDO',
    );
  }
}
