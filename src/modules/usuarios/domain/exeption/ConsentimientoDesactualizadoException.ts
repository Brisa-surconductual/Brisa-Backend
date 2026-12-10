import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class ConsentimientoDesactualizadoException extends ExcepcionDominio {
  readonly tipo = 'PROHIBIDO' as const;

  constructor() {
    super(
      'Debe aceptar la actualización del consentimiento para continuar.',
      'CONSENTIMIENTO_DESACTUALIZADO',
    );
  }
}
