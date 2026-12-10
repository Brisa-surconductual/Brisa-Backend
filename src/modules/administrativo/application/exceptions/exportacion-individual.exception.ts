import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

const ERRORES_EXPORTACION_INDIVIDUAL = {
  PARTICIPANTE_NO_ENCONTRADO: 'NO_ENCONTRADO',
  INCONSISTENCIA_PARTICIPANTE: 'CONFLICTO',
  SIN_INDICADORES: 'NO_PROCESABLE',
  M05_NO_DISPONIBLE: 'NO_DISPONIBLE',
  EXPORTACION_ABORTADA: 'FALLO_INTERNO',
} as const;

export type CodigoErrorExportacionIndividual =
  keyof typeof ERRORES_EXPORTACION_INDIVIDUAL;

/** Errores de la exportación CSV individual (RF-145), con cuerpo `{ status, codigo, mensaje }`. */
export class ExportacionIndividualException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(
    readonly codigo: CodigoErrorExportacionIndividual,
    opciones: { cause?: unknown } = {},
  ) {
    super(codigo, codigo, undefined, { cause: opciones.cause });
    this.tipo = ERRORES_EXPORTACION_INDIVIDUAL[codigo];
  }
}
