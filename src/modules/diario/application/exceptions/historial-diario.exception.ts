import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

/** Errores del historial del Diario (RF-47 / RF-48). El filtro fija status y texto. */
export type CodigoHistorialDiario =
  | 'DIARIO_RANGO_FECHAS_INVALIDO'
  | 'DIARIO_FILTRO_INVALIDO'
  | 'DIARIO_CONSULTA_INVALIDA'
  | 'DIARIO_ACCESO_NO_PERMITIDO'
  | 'DIARIO_HISTORIAL_NO_DISPONIBLE';

const TIPOS = {
  DIARIO_RANGO_FECHAS_INVALIDO: 'SOLICITUD_INVALIDA',
  DIARIO_FILTRO_INVALIDO: 'SOLICITUD_INVALIDA',
  DIARIO_CONSULTA_INVALIDA: 'SOLICITUD_INVALIDA',
  DIARIO_ACCESO_NO_PERMITIDO: 'PROHIBIDO',
  DIARIO_HISTORIAL_NO_DISPONIBLE: 'FALLO_INTERNO',
} as const satisfies Record<CodigoHistorialDiario, TipoErrorDominio>;

export class HistorialDiarioException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(
    readonly codigo: CodigoHistorialDiario,
    options?: ErrorOptions,
  ) {
    super(codigo, codigo, undefined, options);
    this.tipo = TIPOS[codigo];
    this.name = 'HistorialDiarioException';
  }
}
