import type { TipoMensaje } from './mensajes.types';
import type { EventoNotificacion } from './enums/evento-notificacion.enum';
import type { EstadoEntrega } from './enums/estado-entrega.enum';
import type { DestinoNotificacion, EnvioPush } from './push.types';
import type { NotificacionHistorial } from './entities/notificacion-historial.entity';

export interface SolicitudMotorEnvio {
  id_usuario: string;
  tipo_mensaje: TipoMensaje;
  evento: EventoNotificacion;
  id_evento: string;
  destino: Exclude<DestinoNotificacion, 'PARTICIPANTES'>;
  ocurrido_en: string;
}

export interface ResultadoMotorEnvio {
  id_notificacion: string;
  estado_entrega: EstadoEntrega;
  causa: string | null;
}

export interface SolicitudMotorPersistida {
  historial: NotificacionHistorial;
  ocurridoEn: Date;
  expiraEn: Date;
  creadoEn: Date;
  reservadoEn: Date | null;
}

export interface EstadoDestinatarioMotor {
  activo: boolean;
  esEstudiante: boolean;
  graduado: boolean;
}

export interface ResumenCupoMotor {
  cantidad: number;
  ultimaEntrega: Date | null;
}

export interface EnvioMotor extends EnvioPush {
  proximoIntentoEn: Date;
  /** Petición iniciada sin resultado guardado: ya no se puede cancelar. */
  enCamino: boolean;
}

export const PRIORIDAD_MENSAJE: Record<TipoMensaje, number> = {
  PREVENCION_RECAIDA: 1,
  RACHA_EN_PAUSA: 2,
  ACOMPANAMIENTO_EMOCIONAL: 3,
  MOTIVACIONAL: 4,
  CELEBRACION_LOGRO: 5,
  RECORDATORIO_USO: 6,
};
