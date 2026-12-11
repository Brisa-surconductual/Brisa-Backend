import type { SuscripcionPush, UrgenciaPush } from '../push.types';

export interface MensajeWebPush {
  /** JSON ya serializado. */
  cuerpo: string;
  ttlSegundos: number;
  urgencia: UrgenciaPush;
  topic: string | null;
}

/** Resultado de enviar a UNA suscripción. */
export type ResultadoWebPush =
  | { tipo: 'ACEPTADA' }
  /** HTTP 404 o 410: la suscripción ya no existe. */
  | { tipo: 'SUSCRIPCION_EXPIRADA' }
  /** Error que puede resolverse reintentando (429, 5xx, red, timeout). */
  | { tipo: 'TRANSITORIO'; detalle: string }
  /** Rechazo definitivo (claves VAPID, mensaje inválido). */
  | { tipo: 'RECHAZADA'; detalle: string };

export abstract class WebPushPort {
  /** Falso si faltan las claves VAPID: no se puede enviar. */
  abstract disponible(): boolean;

  abstract enviar(
    suscripcion: SuscripcionPush,
    mensaje: MensajeWebPush,
  ): Promise<ResultadoWebPush>;
}
