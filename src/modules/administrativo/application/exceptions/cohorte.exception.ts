import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';
import type { AdministrativoDomainException } from '../../domain/exceptions/domain.exception';

const ERRORES_COHORTE = {
  ERROR_CONSULTA_COHORTE: 'FALLO_INTERNO',
  NOMBRE_COHORTE_DUPLICADO: 'CONFLICTO',
  COHORTE_SIN_CAMBIOS: 'SOLICITUD_INVALIDA',
  COHORTE_NO_ENCONTRADA: 'NO_ENCONTRADO',
  NOMBRE_COHORTE_INVALIDO: 'SOLICITUD_INVALIDA',
  FECHAS_COHORTE_INVALIDAS: 'SOLICITUD_INVALIDA',
  CRONOGRAMA_NO_ENCONTRADO: 'NO_ENCONTRADO',
  CRONOGRAMA_NO_ACTIVO: 'NO_PROCESABLE',
  CRONOGRAMA_BASE_NO_ASIGNABLE: 'NO_PROCESABLE',
  CRONOGRAMA_YA_ASIGNADO_A_COHORTE: 'CONFLICTO',
  FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA: 'NO_PROCESABLE',
  FECHA_INICIO_COHORTE_NO_EDITABLE: 'CONFLICTO',
  TRANSICION_COHORTE_INVALIDA: 'CONFLICTO',
  PARTICIPANTE_EN_OTRA_COHORTE_ACTIVA: 'CONFLICTO',
  ROL_INVALIDO: 'PROHIBIDO',
  ERROR_PERSISTENCIA_COHORTE: 'FALLO_INTERNO',
} as const;

export type CodigoErrorCohorte = keyof typeof ERRORES_COHORTE;

function esCodigoErrorCohorte(codigo: string): codigo is CodigoErrorCohorte {
  return Object.hasOwn(ERRORES_COHORTE, codigo);
}

/** Mensaje con los nombres concretos del caso; sin él se usa el del catálogo. */
export interface DetalleCohorteException {
  mensaje?: string;
  detalles?: unknown;
}

/** Errores de gestión y consulta de cohortes (RF-124). */
export class CohorteException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;
  readonly mensajePersonalizado?: string;

  constructor(
    codigo: CodigoErrorCohorte,
    cause?: unknown,
    { mensaje, detalles }: DetalleCohorteException = {},
  ) {
    super(mensaje ?? codigo, codigo, detalles, { cause });
    this.mensajePersonalizado = mensaje;
    this.tipo = ERRORES_COHORTE[codigo];
  }

  /** Traduce una regla de dominio incumplida a su respuesta HTTP vigente. */
  static desdeDominio(error: AdministrativoDomainException): CohorteException {
    return esCodigoErrorCohorte(error.codigo)
      ? new CohorteException(error.codigo, undefined, {
          mensaje: error.message,
          detalles: error.detalles,
        })
      : new CohorteException('ERROR_PERSISTENCIA_COHORTE', error);
  }
}
