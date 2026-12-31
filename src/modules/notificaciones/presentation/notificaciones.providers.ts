import { PreferenciaNotificacionesController } from './controllers/preferencia-notificaciones.controller';
import { HistorialNotificacionesController } from './controllers/historial-notificaciones.controller';
import { SuscripcionesPushController } from './controllers/suscripciones-push.controller';
import { MetricasNotificacionesController } from './controllers/metricas-notificaciones.controller';

export const NotificacionesPresentationProviders = [
  SuscripcionesPushController,
  HistorialNotificacionesController,
  PreferenciaNotificacionesController,
  MetricasNotificacionesController,
];
