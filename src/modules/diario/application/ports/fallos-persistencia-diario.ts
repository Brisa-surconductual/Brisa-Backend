import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';
import { MENSAJES_DATOS_DIARIO_SEGUIMIENTO } from '../exceptions/datos-diario-seguimiento.exception';

export class HistorialDiarioNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;
  readonly codigo = 'DIARIO_HISTORIAL_NO_DISPONIBLE' as const;

  constructor(cause: unknown) {
    super(
      'DIARIO_HISTORIAL_NO_DISPONIBLE',
      'DIARIO_HISTORIAL_NO_DISPONIBLE',
      cause,
    );
  }
}

export class RegistroDiarioNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE' as const;
  readonly detalle = undefined;

  constructor(
    readonly codigo: 'DIARIO_NO_DISPONIBLE' | 'DIARIO_CATALOGO_NO_VIGENTE',
    cause: unknown,
  ) {
    super(codigo, codigo, cause);
  }
}

export class DatosDiarioSeguimientoNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE' as const;
  readonly codigo = 'DIARIO_SEGUIMIENTO_NO_DISPONIBLE' as const;
  readonly mensaje =
    MENSAJES_DATOS_DIARIO_SEGUIMIENTO.DIARIO_SEGUIMIENTO_NO_DISPONIBLE;

  constructor(cause: unknown) {
    super(
      'DIARIO_SEGUIMIENTO_NO_DISPONIBLE',
      'DIARIO_SEGUIMIENTO_NO_DISPONIBLE',
      cause,
    );
  }
}
