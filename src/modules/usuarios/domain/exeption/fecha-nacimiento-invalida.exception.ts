import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class FechaNacimientoInvalidaException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor(
    mensaje = 'La fecha de nacimiento debe ser una fecha válida y no futura.',
  ) {
    super(mensaje, 'FECHA_NACIMIENTO_INVALIDA');
  }
}
