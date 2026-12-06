export type CodigoDatosDiarioSeguimiento =
  | 'DIARIO_PERIODO_INVALIDO'
  | 'DIARIO_CONSULTA_INVALIDA'
  | 'DIARIO_UNIDAD_TEMPORAL_INVALIDA'
  | 'MODULO_NO_AUTORIZADO'
  | 'DIARIO_USUARIO_NO_ENCONTRADO'
  | 'DIARIO_CONSENTIMIENTO_NO_VIGENTE'
  | 'DIARIO_SEGUIMIENTO_NO_DISPONIBLE';

// Mensajes internos para M-05 (RF-51); van tanto por el puerto como por HTTP.
export const MENSAJES_DATOS_DIARIO_SEGUIMIENTO: Record<
  CodigoDatosDiarioSeguimiento,
  string
> = {
  DIARIO_PERIODO_INVALIDO:
    'El rango de fechas solicitado es inválido. La fecha de inicio debe ser igual o anterior a la fecha de fin.',
  DIARIO_CONSULTA_INVALIDA: 'Los parámetros de consulta no son válidos.',
  DIARIO_UNIDAD_TEMPORAL_INVALIDA:
    'La unidad temporal de referencia no pertenece al cronograma del usuario.',
  MODULO_NO_AUTORIZADO:
    'El módulo no está autorizado para consultar el diario.',
  DIARIO_USUARIO_NO_ENCONTRADO:
    'El usuario solicitado no está registrado en el sistema.',
  DIARIO_CONSENTIMIENTO_NO_VIGENTE:
    'Los datos del usuario no pueden ser expuestos. El consentimiento de tratamiento de datos no se encuentra vigente.',
  DIARIO_SEGUIMIENTO_NO_DISPONIBLE:
    'El repositorio de entradas del diario no está disponible temporalmente. Reintente la consulta en unos momentos.',
};

export const MENSAJE_METRICAS_NO_DISPONIBLES =
  'Las métricas de actividad del diario no están disponibles temporalmente. Los datos estructurados por entrada están disponibles.';

export const MENSAJE_METRICAS_SIN_CALCULO =
  'Las métricas de actividad aún no se han calculado para el usuario; los valores corresponden al estado inicial.';

export class DatosDiarioSeguimientoException extends Error {
  readonly mensaje: string;

  constructor(
    readonly codigo: CodigoDatosDiarioSeguimiento,
    options?: ErrorOptions,
  ) {
    super(codigo, options);
    this.name = 'DatosDiarioSeguimientoException';
    this.mensaje = MENSAJES_DATOS_DIARIO_SEGUIMIENTO[codigo];
  }
}
