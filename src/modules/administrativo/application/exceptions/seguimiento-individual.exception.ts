import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

const ERRORES_SEGUIMIENTO_INDIVIDUAL = {
  PARTICIPANTE_NO_ENCONTRADO: 'NO_ENCONTRADO',
  INCONSISTENCIA_PARTICIPANTE: 'CONFLICTO',
  M05_NO_DISPONIBLE: 'NO_DISPONIBLE',
  M06_NO_DISPONIBLE: 'NO_DISPONIBLE',
  M07_NO_DISPONIBLE: 'NO_DISPONIBLE',
  ERROR_CONSULTA_SEGUIMIENTO: 'FALLO_INTERNO',
  ERROR_CONSULTA_NARRATIVA: 'FALLO_INTERNO',
  ERROR_CONSULTA_NOTIFICACIONES: 'FALLO_INTERNO',
} as const;

export type CodigoErrorSeguimientoIndividual =
  keyof typeof ERRORES_SEGUIMIENTO_INDIVIDUAL;

/**
 * Errores de las consultas individuales de un participante: perfil y alertas
 * (RF-128, RF-129), progresión narrativa (RF-130) e interacción con
 * notificaciones (RF-131).
 */
export class SeguimientoIndividualException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(
    readonly codigo: CodigoErrorSeguimientoIndividual,
    opciones: { cause?: unknown } = {},
  ) {
    super(codigo, codigo, undefined, { cause: opciones.cause });
    this.tipo = ERRORES_SEGUIMIENTO_INDIVIDUAL[codigo];
  }
}
