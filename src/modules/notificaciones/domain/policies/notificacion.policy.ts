import type { PayloadPush } from '../push.types';

/** RF-170: emisor fijo de todas las notificaciones. */
export const NOMBRE_EMISOR = 'Brisa';

/** JSON que recibe el dispositivo. */
export interface NotificacionPush extends PayloadPush {
  id_notificacion: string;
  titulo: typeof NOMBRE_EMISOR;
}

/**
 * Único lugar donde se arma una notificación. Cada tipo aporta solo el cuerpo
 * y el destino; se copian uno a uno para que nada más (p. ej. un título de un
 * envío ya encolado) llegue al dispositivo.
 */
export function construirNotificacion(
  idNotificacion: string,
  { cuerpo, destino }: PayloadPush,
): NotificacionPush {
  return {
    id_notificacion: idNotificacion,
    titulo: NOMBRE_EMISOR,
    cuerpo,
    destino,
  };
}
