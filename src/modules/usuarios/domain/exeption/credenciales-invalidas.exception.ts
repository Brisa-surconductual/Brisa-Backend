import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class CredencialesInvalidasException extends ExcepcionDominio {
  readonly tipo = 'NO_AUTENTICADO' as const;

  constructor(readonly captchaRequerido = false) {
    super(
      'Credenciales inválidas. Verifique su correo electrónico y contraseña.',
      'CREDENCIALES_INVALIDAS',
    );
  }
}
