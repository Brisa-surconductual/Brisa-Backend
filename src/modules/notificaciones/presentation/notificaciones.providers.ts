import { PreferenciaNotificacionesController } from './controllers/preferencia-notificaciones.controller';
import { HistorialNotificacionesController } from './controllers/historial-notificaciones.controller';
import { SuscripcionesPushController } from './controllers/suscripciones-push.controller';

export const NotificacionesPresentationProviders = [
  SuscripcionesPushController,
  HistorialNotificacionesController,
  PreferenciaNotificacionesController,
];
