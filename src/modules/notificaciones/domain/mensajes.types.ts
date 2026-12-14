import { ExcepcionDominio } from '../../../shared/domain/exceptions';

/** RF-84. */
export const TIPOS_MENSAJE = [
  'RECORDATORIO_USO',
  'PREVENCION_RECAIDA',
  'MOTIVACIONAL',
  'ACOMPANAMIENTO_EMOCIONAL',
  'RACHA_EN_PAUSA',
  'CELEBRACION_LOGRO',
] as const;
export const ESTADOS_MENSAJE = ['ACTIVO', 'INACTIVO'] as const;
/** RF-86. FIN_DE_SEMANA no es una franja: es una marca adicional. */
export const MOMENTOS_ENTREGA = [
  'MANANA',
  'TARDE',
  'NOCHE',
  'FIN_DE_SEMANA',
] as const;

export type TipoMensaje = (typeof TIPOS_MENSAJE)[number];
export type EstadoMensaje = (typeof ESTADOS_MENSAJE)[number];
export type MomentoEntrega = (typeof MOMENTOS_ENTREGA)[number];

export interface MensajeBanco {
  idMensaje: string;
  tipo: TipoMensaje;
  contenido: string;
  estado: EstadoMensaje;
  momentos: MomentoEntrega[];
  validadoEn: Date | null;
  creadoEn: Date;
  actualizadoEn: Date;
}

export type CodigoBancoMensajes =
  | 'MENSAJE_INCOMPLETO'
  | 'CONTENIDO_NO_PERMITIDO'
  | 'MOMENTO_INVALIDO'
  | 'MENSAJE_ACTIVO_SIN_MOMENTO'
  | 'TERMINOS_RESTRINGIDOS'
  | 'LISTA_TERMINOS_INVALIDA'
  | 'LISTA_TERMINOS_NO_CONFIGURADA'
  | 'MENSAJE_NO_ENCONTRADO';

const NO_ENCONTRADOS: CodigoBancoMensajes[] = [
  'MENSAJE_NO_ENCONTRADO',
  'LISTA_TERMINOS_NO_CONFIGURADA',
];

/** El mensaje es el código: el texto al usuario lo pone quien expone el error. */
export class BancoMensajesError extends ExcepcionDominio {
  readonly tipo: 'SOLICITUD_INVALIDA' | 'NO_ENCONTRADO';

  constructor(
    readonly codigo: CodigoBancoMensajes,
    readonly terminosDetectados: string[] = [],
  ) {
    super(codigo, codigo);
    this.tipo = NO_ENCONTRADOS.includes(codigo)
      ? 'NO_ENCONTRADO'
      : 'SOLICITUD_INVALIDA';
  }
}
