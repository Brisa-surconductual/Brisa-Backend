import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class AlcanceSesionInsuficienteException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'La sesión actual no tiene alcance para acceder a esta funcionalidad.',
      'ALCANCE_SESION_INSUFICIENTE',
    );
  }
}
