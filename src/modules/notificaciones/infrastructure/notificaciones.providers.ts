import { PreferenciaNotificacionesRepository } from '../domain/repositories/preferencia-notificaciones.repository';
import { PrismaPreferenciaNotificacionesRepository } from './persistence/prisma-preferencia-notificaciones.repository';
import { HistorialNotificacionesRepository } from '../domain/repositories/historial-notificaciones.repository';
import { RecepcionRegistroCompletadoRepository } from '../domain/repositories/recepcion-registro-completado.repository';
import { PrismaRecepcionRegistroCompletadoRepository } from './persistence/prisma-recepcion-registro-completado.repository';
import { PrismaHistorialNotificacionesRepository } from './persistence/prisma-historial-notificaciones.repository';
import { WebPushPort } from '../domain/ports/web-push.port';
import { EnviosPushRepository } from '../domain/repositories/envios-push.repository';
import { SuscripcionesPushRepository } from '../domain/repositories/suscripciones-push.repository';
import { PrismaEnviosPushRepository } from './prisma-envios-push.repository';
import { PrismaSuscripcionesPushRepository } from './prisma-suscripciones-push.repository';
import { ProcesarEnviosPushCron } from './procesar-envios-push.cron';
import { WebPushAdapter } from './web-push.adapter';
import { DatosAvisoNuevoEstudiantePort } from '../application/ports/datos-aviso-nuevo-estudiante.port';
import { PrismaDatosAvisoNuevoEstudianteAdapter } from './persistence/prisma-datos-aviso-nuevo-estudiante.adapter';
import { SeleccionMensajesRepository } from '../domain/repositories/seleccion-mensajes.repository';
import { PrismaSeleccionMensajesRepository } from './persistence/prisma-seleccion-mensajes.repository';
import { MotorEnvioRepository } from '../domain/repositories/motor-envio.repository';
import { PrismaMotorEnvioRepository } from './persistence/prisma-motor-envio.repository';
import { ProcesarMotorEnvioCron } from './procesar-motor-envio.cron';
import { SilencioNotificacionesRepository } from '../domain/repositories/silencio-notificaciones.repository';
import { PrismaSilencioNotificacionesRepository } from './persistence/prisma-silencio-notificaciones.repository';
import { MetricasNotificacionesRepository } from '../domain/repositories/metricas-notificaciones.repository';
import { PrismaMetricasNotificacionesRepository } from './persistence/prisma-metricas-notificaciones.repository';
import { TotalesNotificacionesPort } from '../application/ports/totales-notificaciones.port';
import { PrismaTotalesNotificacionesAdapter } from './persistence/prisma-totales-notificaciones.adapter';

export const NotificacionesInfrastructureProviders = [
  {
    provide: SilencioNotificacionesRepository,
    useClass: PrismaSilencioNotificacionesRepository,
  },
  { provide: MotorEnvioRepository, useClass: PrismaMotorEnvioRepository },
  ProcesarMotorEnvioCron,
  {
    provide: SeleccionMensajesRepository,
    useClass: PrismaSeleccionMensajesRepository,
  },
  {
    provide: RecepcionRegistroCompletadoRepository,
    useClass: PrismaRecepcionRegistroCompletadoRepository,
  },
  {
    provide: PreferenciaNotificacionesRepository,
    useClass: PrismaPreferenciaNotificacionesRepository,
  },
  {
    provide: HistorialNotificacionesRepository,
    useClass: PrismaHistorialNotificacionesRepository,
  },
  { provide: WebPushPort, useClass: WebPushAdapter },
  {
    provide: DatosAvisoNuevoEstudiantePort,
    useClass: PrismaDatosAvisoNuevoEstudianteAdapter,
  },
  {
    provide: SuscripcionesPushRepository,
    useClass: PrismaSuscripcionesPushRepository,
  },
  { provide: EnviosPushRepository, useClass: PrismaEnviosPushRepository },
  ProcesarEnviosPushCron,
  {
    provide: MetricasNotificacionesRepository,
    useClass: PrismaMetricasNotificacionesRepository,
  },
  {
    provide: TotalesNotificacionesPort,
    useClass: PrismaTotalesNotificacionesAdapter,
  },
];
