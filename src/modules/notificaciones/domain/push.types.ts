import { ExcepcionDominio } from '../../../shared/domain/exceptions';
import type { CAUSA_OPT_OUT_ACTIVO } from './enums/causa-notificacion.enum';

export type EstadoEnvioPush =
  | 'PENDIENTE'
  | 'EN_PROCESO'
  | 'ENTREGADA'
  | 'FALLIDA'
  | 'EXPIRADA'
  | 'CANCELADA';

export type UrgenciaPush = 'very-low' | 'low' | 'normal' | 'high';

export type DestinoNotificacion =
  'CHAT' | 'DIARIO' | 'GAMIFICACION' | 'PARTICIPANTES';

/** Causas técnicas que reporta la capa de entrega (RF-94). */
export type CausaEnvioPush =
  | 'SUSCRIPCION_NO_REGISTRADA'
  | 'SUSCRIPCION_INVALIDA'
  | 'MAX_REINTENTOS_ALCANZADO'
  | 'PAYLOAD_INVALIDO'
  | 'PUSH_NO_CONFIGURADO'
  | 'PUSH_RECHAZADO'
  | 'TTL_EXPIRADO_EN_INVOCACION'
  | 'TTL_EXPIRADO_EN_REINTENTO'
  | 'GRADUACION_SIMBOLICA'
  | 'SOS_ACTIVO'
  | 'USUARIO_INACTIVO'
  | 'SERVICIO_PUSH_NO_DISPONIBLE'
  | 'FRANJA_HORARIA'
  | 'LIMITE_DIARIO'
  | 'INTERVALO_MINIMO'
  | 'SIN_MENSAJE_DISPONIBLE'
  | typeof CAUSA_OPT_OUT_ACTIVO;

/** Contenido variable de cada tipo; el título lo pone el sistema (RF-170). */
export interface PayloadPush {
  cuerpo: string;
  destino?: DestinoNotificacion;
}

export interface SolicitudEnvioPush {
  idNotificacion: string;
  idUsuario: string;
  payload: PayloadPush;
  /** Tiempo de vida restante del mensaje, en segundos. */
  ttlSegundos: number;
  tokenMotor?: string;
  urgencia?: UrgenciaPush;
  /** Solo letras, números, "-" y "_" (máximo 32). Por omisión, el id sin guiones. */
  topic?: string;
}

export interface ResultadoEnvioPush {
  idNotificacion: string;
  estado: EstadoEnvioPush;
  causa: CausaEnvioPush | null;
  intentos: number;
  entregadoEn: Date | null;
}

export interface SuscripcionPush {
  idSuscripcion: string;
  idUsuario: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface NuevaSuscripcionPush {
  idUsuario: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  agenteUsuario: string | null;
}

export interface EnvioPush {
  idEnvio: string;
  idNotificacion: string;
  idUsuario: string;
  payload: PayloadPush;
  urgencia: UrgenciaPush;
  topic: string | null;
  expiraEn: Date;
  estado: EstadoEnvioPush;
  intentos: number;
  causa: CausaEnvioPush | null;
  entregadoEn: Date | null;
}

export interface ResultadoIntentoEnvio {
  estado: EstadoEnvioPush;
  intentos: number;
  proximoIntentoEn: Date | null;
  causa: CausaEnvioPush | null;
  ultimoError: string | null;
  entregadoEn: Date | null;
}

export class NotificacionesError extends ExcepcionDominio {
  readonly tipo: 'SOLICITUD_INVALIDA' | 'NO_ENCONTRADO';

  constructor(
    readonly codigo:
      | 'NOTIFICACIONES_SUSCRIPCION_INVALIDA'
      | 'NOTIFICACIONES_RUTA_NO_DISPONIBLE',
    mensaje: string,
  ) {
    super(mensaje, codigo);
    this.tipo =
      codigo === 'NOTIFICACIONES_RUTA_NO_DISPONIBLE'
        ? 'NO_ENCONTRADO'
        : 'SOLICITUD_INVALIDA';
  }
}
