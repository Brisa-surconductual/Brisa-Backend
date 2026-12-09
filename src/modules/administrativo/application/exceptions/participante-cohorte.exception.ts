import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

const ERRORES_PARTICIPANTE_COHORTE = {
  COHORTE_NO_ACTIVA: 'NO_PROCESABLE',
  PARTICIPANTE_NO_ENCONTRADO: 'NO_ENCONTRADO',
  PARTICIPANTE_NO_ASIGNADO: 'NO_ENCONTRADO',
  PARTICIPANTE_YA_ASIGNADO: 'CONFLICTO',
  PARTICIPANTE_EN_OTRA_COHORTE_ACTIVA: 'CONFLICTO',
  PARTICIPANTE_NO_CUMPLE_REQUISITOS: 'NO_PROCESABLE',
  CRONOGRAMA_BASE_NO_DISPONIBLE: 'CONFLICTO',
  ERROR_PERSISTENCIA_PARTICIPANTES: 'FALLO_INTERNO',
} as const;

export type CodigoErrorParticipanteCohorte =
  keyof typeof ERRORES_PARTICIPANTE_COHORTE;

export interface OpcionesParticipanteCohorteException {
  cause?: unknown;
  codigoParticipante?: string;
}

/** Errores de consulta, asignación y retiro de participantes (RF-125). */
export class ParticipanteCohorteException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(
    codigo: CodigoErrorParticipanteCohorte,
    opciones: OpcionesParticipanteCohorteException = {},
  ) {
    super(
      codigo,
      codigo,
      opciones.codigoParticipante
        ? { codigo_participante: opciones.codigoParticipante }
        : undefined,
      { cause: opciones.cause },
    );
    this.tipo = ERRORES_PARTICIPANTE_COHORTE[codigo];
  }
}
