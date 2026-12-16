import type { EventoVariableRegistrada } from './evento-variable-registrada';
import type {
  EstadoIntervencionSos,
  EstadoSesionAnteriorSos,
} from '../../domain/enums/intervencion-sos.enum';
import type { TipoCravingClinico } from '../../domain/enums/perfil-clinico.enum';
import type { EventoSesionFinalizada } from './evento-sesion-finalizada';

export const EVENTO_SOS_ACTIVADO = 'chat.sos-activado';
export const TIPO_EVENTO_SOS_ACTIVADO = 'CHAT_SOS_ACTIVADO';

/**
 * RF-43: evento de craving elevado para M05. Se escribe en el outbox de RF-39
 * al cerrar la intervención, con la duración real medida en el servidor.
 * El nivel es el valor etiquetado en la sesión y puede estar ausente.
 */
export interface EventoSosActivado {
  id_evento: string;
  tipo: typeof TIPO_EVENTO_SOS_ACTIVADO;
  version: '2.0';
  id_usuario: string;
  id_intervencion: string;
  id_sesion: string;
  /** ISO 8601 UTC: momento de activación según el servidor. */
  timestamp_activacion: string;
  tipo_craving: TipoCravingClinico | null;
  /** Segundos enteros, entre 0 y 60. */
  duracion_intervencion: number;
  estado_intervencion: Exclude<
    EstadoIntervencionSos,
    EstadoIntervencionSos.EN_CURSO
  >;
  nivel_deseo_reportado: number | null;
  estado_sesion_anterior: EstadoSesionAnteriorSos;
}

/** Eventos que Chat entrega a M05 por el outbox de RF-39. */
export type EventoSeguimientoChat =
  EventoSesionFinalizada | EventoSosActivado | EventoVariableRegistrada;
