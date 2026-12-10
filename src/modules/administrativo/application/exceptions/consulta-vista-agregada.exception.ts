import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

/** Fallo técnico al consultar una vista agregada (RF-132 a RF-134). */
export class ConsultaVistaAgregadaException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(mensaje: string, cause?: unknown) {
    super(mensaje, 'ERROR_CONSULTA_VISTA_AGREGADA', cause);
  }
}
