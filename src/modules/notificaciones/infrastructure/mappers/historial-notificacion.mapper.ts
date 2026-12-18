import type {
  NotificacionHistorial,
  RolDestinatario,
} from '../../domain/entities/notificacion-historial.entity';
import type { EstadoEntrega } from '../../domain/enums/estado-entrega.enum';
import type { EventoNotificacion } from '../../domain/enums/evento-notificacion.enum';
import type { TipoNotificacion } from '../../domain/enums/tipo-notificacion.enum';
import type { DestinoNotificacion } from '../../domain/push.types';

/** Fila de `notificaciones.historial` con los enums leídos como texto. */
export interface FilaHistorial {
  id_notificacion: string;
  id_usuario: string;
  rol_destinatario: RolDestinatario;
  tipo_mensaje: TipoNotificacion;
  id_mensaje: string | null;
  texto: string;
  evento: EventoNotificacion;
  id_evento: string;
  destino: DestinoNotificacion | null;
  canal: 'WEB_PUSH';
  estado_entrega: EstadoEntrega;
  causa: string | null;
  creado_en: Date;
  entregado_en: Date | null;
  tipo_interaccion: string | null;
  interaccion_en: Date | null;
  leida_en: Date | null;
}

export const COLUMNAS_HISTORIAL = `id_notificacion, id_usuario, rol_destinatario::text AS rol_destinatario,
  tipo_mensaje::text AS tipo_mensaje, id_mensaje, texto, evento, id_evento, destino,
  canal::text AS canal, estado_entrega::text AS estado_entrega, causa, creado_en,
  entregado_en, tipo_interaccion, interaccion_en, leida_en`;

export function aNotificacionHistorial(
  f: FilaHistorial,
): NotificacionHistorial {
  return {
    idNotificacion: f.id_notificacion,
    idUsuario: f.id_usuario,
    rolDestinatario: f.rol_destinatario,
    tipoMensaje: f.tipo_mensaje,
    idMensaje: f.id_mensaje,
    texto: f.texto,
    evento: f.evento,
    idEvento: f.id_evento,
    destino: f.destino,
    canal: f.canal,
    estadoEntrega: f.estado_entrega,
    causa: f.causa,
    creadoEn: f.creado_en,
    entregadoEn: f.entregado_en,
    tipoInteraccion: f.tipo_interaccion,
    interaccionEn: f.interaccion_en,
    leidaEn: f.leida_en,
  };
}
