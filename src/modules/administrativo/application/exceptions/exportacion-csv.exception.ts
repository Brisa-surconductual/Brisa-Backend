import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

const ERRORES_EXPORTACION_CSV = {
  ACCESO_DENEGADO: 'PROHIBIDO',
  COHORTE_NO_ACTIVA: 'NO_PROCESABLE',
  SIN_INDICADORES_CONSOLIDADOS: 'NO_PROCESABLE',
  ERROR_GENERACION_CSV: 'FALLO_INTERNO',
} as const;

export type CodigoErrorExportacionCsv = keyof typeof ERRORES_EXPORTACION_CSV;

/** Errores de la exportación CSV agregada de la cohorte (RF-144). */
export class ExportacionCsvException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(codigo: CodigoErrorExportacionCsv, cause?: unknown) {
    super(codigo, codigo, undefined, { cause });
    this.tipo = ERRORES_EXPORTACION_CSV[codigo];
  }
}
