export const TIPOS_MENSAJE_NOTIFICACION = [
  'RECORDATORIO_USO',
  'PREVENCION_RECAIDA',
  'MOTIVACIONAL',
  'ACOMPANAMIENTO_EMOCIONAL',
  'RACHA_EN_PAUSA',
  'CELEBRACION_LOGRO',
] as const;
export const ESTADOS_MENSAJE_NOTIFICACION = ['ACTIVO', 'INACTIVO'] as const;

export type TipoMensajeNotificacion =
  (typeof TIPOS_MENSAJE_NOTIFICACION)[number];
export type EstadoMensajeNotificacion =
  (typeof ESTADOS_MENSAJE_NOTIFICACION)[number];

export type AccionMensajeNotificacion =
  | 'CREAR_MENSAJE'
  | 'EDITAR_MENSAJE'
  | 'ACTIVAR_MENSAJE'
  | 'INACTIVAR_MENSAJE'
  | 'ACTUALIZAR_TERMINOS_RESTRINGIDOS';

export interface ConsultaMensajesNotificacion {
  tipo_mensaje?: TipoMensajeNotificacion;
  estado?: EstadoMensajeNotificacion;
  offset: number;
  limit: number;
}

export interface CrearMensajeNotificacion {
  tipo_mensaje: TipoMensajeNotificacion;
  contenido_mensaje: string;
  /** RF-86: M07 valida los valores permitidos. */
  momentos_entrega?: string[];
  justificacion_cambio?: string;
}

export type EditarMensajeNotificacion = Partial<CrearMensajeNotificacion>;

export interface ResultadoMensajeNotificacion {
  id_mensaje: string;
  estado: EstadoMensajeNotificacion;
}

export interface PaginaMensajesNotificacion {
  items: Array<
    ResultadoMensajeNotificacion & {
      tipo_mensaje: TipoMensajeNotificacion;
      contenido_mensaje: string;
      momentos_entrega: string[];
      fecha_actualizacion: string;
    }
  >;
  total: number;
  offset: number;
  limit: number;
}

export interface ActualizarTerminosRestringidos {
  terminos: string[];
  justificacion_cambio?: string;
}

export interface TerminosRestringidos {
  terminos: string[];
  fecha_actualizacion: string;
  aplica_retroactivamente: false;
  /** RF-85: activos que contienen términos nuevos, al guardar la lista. */
  mensajes_activos_afectados?: Array<{
    id_mensaje: string;
    contenido_mensaje: string;
    terminos_detectados: string[];
    /** Permiten editar el mensaje sin volver a consultarlo. */
    tipo_mensaje: TipoMensajeNotificacion;
    momentos_entrega: string[];
  }>;
}
