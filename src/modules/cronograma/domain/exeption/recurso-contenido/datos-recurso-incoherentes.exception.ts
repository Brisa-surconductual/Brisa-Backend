import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class DatosRecursoIncoherentesException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'Los datos del recurso no son coherentes con el tipo seleccionado.',
      'DATOS_RECURSO_INCOHERENTES',
    );
  }
}
