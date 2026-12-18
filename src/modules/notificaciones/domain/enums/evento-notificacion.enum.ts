import type { TipoNotificacion } from './tipo-notificacion.enum';

/** A quién va dirigido un evento. El equipo son ADMINISTRATIVO y COORDINADOR_PSI. */
export type DestinatarioEvento = 'ESTUDIANTE' | 'EQUIPO_PSICOLOGIA';

export interface DefinicionEvento {
  tipo: TipoNotificacion;
  destinatario: DestinatarioEvento;
}

/**
 * Espejo del catálogo `notificaciones.catalogo_evento`. Un evento nuevo se
 * agrega aquí y en una migración de datos.
 */
export const EVENTOS_NOTIFICACION = {
  REGISTRO_COMPLETADO: {
    tipo: 'NUEVO_ESTUDIANTE',
    destinatario: 'EQUIPO_PSICOLOGIA',
  },
  INACTIVIDAD_DIARIA: { tipo: 'RECORDATORIO_USO', destinatario: 'ESTUDIANTE' },
} as const satisfies Record<string, DefinicionEvento>;

export type EventoNotificacion = keyof typeof EVENTOS_NOTIFICACION;
