import type { DestinoNotificacion } from '../push.types';
import type { EstadoEntrega } from '../enums/estado-entrega.enum';
import type { EventoNotificacion } from '../enums/evento-notificacion.enum';
import type { TipoNotificacion } from '../enums/tipo-notificacion.enum';

export type RolDestinatario =
  'ESTUDIANTE' | 'ADMINISTRATIVO' | 'COORDINADOR_PSI';

/** Una fila del historial (RF-95). `leidaEn` e `interaccionEn` son independientes. */
export interface NotificacionHistorial {
  idNotificacion: string;
  idUsuario: string;
  rolDestinatario: RolDestinatario;
  tipoMensaje: TipoNotificacion;
  idMensaje: string | null;
  texto: string;
  evento: EventoNotificacion;
  /** Identifica el suceso (fecha, uuid...). Para el registro, nunca es el id del estudiante. */
  idEvento: string;
  destino: DestinoNotificacion | null;
  canal: 'WEB_PUSH';
  estadoEntrega: EstadoEntrega;
  causa: string | null;
  creadoEn: Date;
  entregadoEn: Date | null;
  tipoInteraccion: string | null;
  interaccionEn: Date | null;
  leidaEn: Date | null;
}

export type NuevaNotificacionHistorial = Pick<
  NotificacionHistorial,
  | 'idNotificacion'
  | 'idUsuario'
  | 'rolDestinatario'
  | 'tipoMensaje'
  | 'idMensaje'
  | 'texto'
  | 'evento'
  | 'idEvento'
  | 'destino'
  | 'estadoEntrega'
  | 'causa'
>;
