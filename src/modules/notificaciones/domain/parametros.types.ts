import { ExcepcionDominio } from '../../../shared/domain/exceptions';

export const TIPOS_PARAMETRO = [
  'LIMITE_DIARIO',
  'INTERVALO_MINIMO',
  'FRANJAS_HORARIAS',
] as const;
export const SEGMENTOS_FRANJA = ['MANANA', 'TARDE', 'NOCHE'] as const;

export type TipoParametro = (typeof TIPOS_PARAMETRO)[number];
export type SegmentoFranja = (typeof SEGMENTOS_FRANJA)[number];

/** Horas HH:MM en UTC-5 (RF-89). Es un `type` para poder guardarse como JSON. */
export type FranjaHoraria = {
  segmento: SegmentoFranja;
  hora_inicio: string;
  hora_fin: string;
  habilitada_dias_habiles: boolean;
  habilitada_fines_semana: boolean;
};

/** Configuración global y vigente del módulo. */
export type ParametrosNotificacion = {
  /** RF-87. */
  LIMITE_DIARIO: { dias_habiles: number; fines_semana: number };
  /** RF-88. */
  INTERVALO_MINIMO: { horas: number };
  /** RF-89. */
  FRANJAS_HORARIAS: FranjaHoraria[];
};

export type CodigoParametros =
  | 'VALOR_PARAMETRO_INVALIDO'
  | 'FORMATO_HORA_INVALIDO'
  | 'HORARIO_FRANJA_INVALIDO'
  | 'FRANJAS_SOLAPADAS'
  | 'SIN_FRANJA_HABILITADA'
  | 'CONFIGURACION_MODIFICADA';

const CONFLICTOS: CodigoParametros[] = [
  'FRANJAS_SOLAPADAS',
  'CONFIGURACION_MODIFICADA',
];

/** Lleva el texto de RF-87 a RF-89, que M08 reenvía sin reinterpretar. */
export class ParametrosNotificacionError extends ExcepcionDominio {
  readonly tipo: 'SOLICITUD_INVALIDA' | 'CONFLICTO';

  constructor(
    readonly codigo: CodigoParametros,
    readonly mensaje: string,
  ) {
    super(mensaje, codigo);
    this.tipo = CONFLICTOS.includes(codigo)
      ? 'CONFLICTO'
      : 'SOLICITUD_INVALIDA';
  }
}
