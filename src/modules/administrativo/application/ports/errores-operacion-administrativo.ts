import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class PersistenciaConsultaDiarioException extends ExcepcionInfraestructura {
  constructor(
    readonly tipo: 'FALLO_INTERNO' | 'NO_DISPONIBLE',
    mensaje: string,
    codigo: string,
    cause: unknown,
  ) {
    super(mensaje, codigo, cause);
  }
}
