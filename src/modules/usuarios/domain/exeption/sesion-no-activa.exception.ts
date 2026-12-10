import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class SesionNoActivaException extends ExcepcionDominio {
  readonly tipo = 'NO_AUTENTICADO' as const;

  constructor() {
    super(
      'No existe una sesión activa. Por favor, inicie sesión nuevamente.',
      'SESION_NO_ACTIVA',
    );
  }
}
