import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class RecursoSinModuloDestinoException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'El recurso debe tener al menos un módulo destino asignado.',
      'RECURSO_SIN_MODULO_DESTINO',
    );
  }
}
