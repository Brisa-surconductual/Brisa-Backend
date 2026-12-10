import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class ConsentimientoVigenteNoConfiguradoException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor() {
    super(
      'No se encontró un consentimiento vigente',
      'CONSENTIMIENTO_VIGENTE_NO_CONFIGURADO',
      undefined,
    );
  }
}
