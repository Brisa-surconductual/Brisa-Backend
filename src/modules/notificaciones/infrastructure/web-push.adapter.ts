import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as webpush from 'web-push';
import {
  type MensajeWebPush,
  type ResultadoWebPush,
  WebPushPort,
} from '../domain/ports/web-push.port';
import type { SuscripcionPush } from '../domain/push.types';

const TIEMPO_MAXIMO_MS = 10_000;
const TOPIC_VALIDO = /^[A-Za-z0-9_-]{1,32}$/;

/** Web Push con claves VAPID. Si faltan, el envío queda deshabilitado. */
@Injectable()
export class WebPushAdapter extends WebPushPort implements OnModuleInit {
  private readonly logger = new Logger(WebPushAdapter.name);
  private configurado = false;

  onModuleInit(): void {
    const { VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
    if (!VAPID_SUBJECT || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
      this.logger.warn(
        'Faltan las claves VAPID: el envío de notificaciones push está deshabilitado.',
      );
      return;
    }
    try {
      webpush.setVapidDetails(
        VAPID_SUBJECT,
        VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY,
      );
      this.configurado = true;
    } catch {
      this.logger.error(
        'Las claves VAPID no son válidas: el envío de notificaciones push está deshabilitado.',
      );
    }
  }

  disponible(): boolean {
    return this.configurado;
  }

  async enviar(
    suscripcion: SuscripcionPush,
    mensaje: MensajeWebPush,
  ): Promise<ResultadoWebPush> {
    try {
      await webpush.sendNotification(
        {
          endpoint: suscripcion.endpoint,
          keys: { p256dh: suscripcion.p256dh, auth: suscripcion.auth },
        },
        mensaje.cuerpo,
        {
          TTL: Math.max(mensaje.ttlSegundos, 0),
          urgency: mensaje.urgencia,
          ...(mensaje.topic && TOPIC_VALIDO.test(mensaje.topic)
            ? { topic: mensaje.topic }
            : {}),
          timeout: TIEMPO_MAXIMO_MS,
        },
      );
      return { tipo: 'ACEPTADA' };
    } catch (error) {
      return clasificarError(error);
    }
  }
}

/** Traduce el error de web-push a una de las cuatro categorías de RF-94. */
export function clasificarError(error: unknown): ResultadoWebPush {
  const estado = (error as { statusCode?: unknown } | null)?.statusCode;
  if (typeof estado !== 'number') {
    // Sin código HTTP: red caída, timeout o DNS.
    return { tipo: 'TRANSITORIO', detalle: 'SIN_RESPUESTA_DEL_SERVICIO_PUSH' };
  }
  if (estado === 404 || estado === 410) return { tipo: 'SUSCRIPCION_EXPIRADA' };
  if (estado === 429 || estado === 408 || estado >= 500) {
    return { tipo: 'TRANSITORIO', detalle: `HTTP_${estado}` };
  }
  return { tipo: 'RECHAZADA', detalle: `HTTP_${estado}` };
}
