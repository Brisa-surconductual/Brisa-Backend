/** Errores del historial del Diario (RF-47 / RF-48). El filtro fija status y texto. */
export type CodigoHistorialDiario =
  | 'DIARIO_RANGO_FECHAS_INVALIDO'
  | 'DIARIO_FILTRO_INVALIDO'
  | 'DIARIO_CONSULTA_INVALIDA'
  | 'DIARIO_CONSENTIMIENTO_NO_VIGENTE'
  | 'DIARIO_ACCESO_NO_PERMITIDO'
  | 'DIARIO_HISTORIAL_NO_DISPONIBLE';

export class HistorialDiarioException extends Error {
  constructor(
    readonly codigo: CodigoHistorialDiario,
    options?: ErrorOptions,
  ) {
    super(codigo, options);
    this.name = 'HistorialDiarioException';
  }
}
