import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CondicionesInicioIncompletasException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'El usuario no cumple con las condiciones necesarias para iniciar el programa.',
      'CONDICIONES_INICIO_INCOMPLETAS',
    );
  }
}
