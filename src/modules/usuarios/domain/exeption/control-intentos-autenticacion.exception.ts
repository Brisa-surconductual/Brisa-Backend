import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class DemasiadosIntentosException extends ExcepcionDominio {
  readonly tipo = 'LIMITE_EXCEDIDO' as const;

  constructor(readonly reintentarEnSegundos: number) {
    super(
      'Demasiados intentos. Intente nuevamente en unos minutos.',
      'DEMASIADOS_INTENTOS',
    );
  }
}

export class CaptchaRequeridoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super('Complete la verificación para continuar.', 'CAPTCHA_REQUERIDO');
  }
}

export class CaptchaInvalidoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor() {
    super(
      'No fue posible validar la verificación. Intente nuevamente.',
      'CAPTCHA_INVALIDO',
    );
  }
}

export class CaptchaNoDisponibleException extends ExcepcionDominio {
  readonly tipo = 'NO_DISPONIBLE' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible verificar su solicitud. Intente nuevamente más tarde.',
      'CAPTCHA_NO_DISPONIBLE',
      undefined,
      { cause },
    );
  }
}
