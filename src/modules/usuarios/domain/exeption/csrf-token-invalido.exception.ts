import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class CsrfTokenInvalidoException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'La solicitud no contiene un token CSRF válido para la sesión.',
      'CSRF_TOKEN_INVALIDO',
    );
  }
}
