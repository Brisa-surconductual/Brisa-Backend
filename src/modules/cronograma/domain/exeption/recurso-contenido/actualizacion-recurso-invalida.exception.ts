import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ActualizacionRecursoInvalidaException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor(
    mensaje = 'Los campos de actualización del recurso no son válidos.',
  ) {
    super(mensaje, 'ACTUALIZACION_RECURSO_INVALIDA');
  }
}
