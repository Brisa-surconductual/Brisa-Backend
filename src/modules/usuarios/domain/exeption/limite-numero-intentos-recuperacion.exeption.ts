import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class LimiteNumeroIntentosRecuperacionException extends ExcepcionDominio {
  readonly tipo = 'LIMITE_EXCEDIDO' as const;

  constructor() {
    super(
      'Número máximo de solicitudes de recuperación alcanzado. Intenta nuevamente más tarde.',
      'LIMITE_SOLICITUDES_RECUPERACION',
    );
  }
}
