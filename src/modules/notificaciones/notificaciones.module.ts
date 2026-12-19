import { forwardRef, Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { RolesGuard } from '../../shared/presentation/guards/role-guard';
import { UsersModule } from '../usuarios/users.module';
import { ConfiguracionPush } from './application/ports/configuracion-push';
import { EnviarNotificacionPushUseCase } from './application/use-cases/enviar-notificacion-push.use-case';
import {
  EliminarSuscripcionPushUseCase,
  RegistrarSuscripcionPushUseCase,
  VerificarSuscripcionPushUseCase,
} from './application/use-cases/gestionar-suscripciones-push.use-case';
import { ProcesarEnviosPendientesUseCase } from './application/use-cases/procesar-envios-pendientes.use-case';
import { ActualizarEstadoNotificacionUseCase } from './application/use-cases/actualizar-estado-notificacion.use-case';
import { ActualizarPreferenciaNotificacionesUseCase } from './application/use-cases/actualizar-preferencia-notificaciones.use-case';
import { ConsultarPreferenciaNotificacionesUseCase } from './application/use-cases/consultar-preferencia-notificaciones.use-case';
import { ConsultarHistorialPropioUseCase } from './application/use-cases/consultar-historial-propio.use-case';
import { MarcarNotificacionLeidaUseCase } from './application/use-cases/marcar-notificacion-leida.use-case';
import { RegistrarAvisoNuevoEstudianteUseCase } from './application/use-cases/registrar-aviso-nuevo-estudiante.use-case';
import { RegistrarNotificacionHistorialUseCase } from './application/use-cases/registrar-notificacion-historial.use-case';
import { OptOutNotificacionesRepository } from './domain/repositories/opt-out-notificaciones.repository';
import { PreferenciaNotificacionesRepository } from './domain/repositories/preferencia-notificaciones.repository';
import { PrismaPreferenciaNotificacionesRepository } from './infrastructure/persistence/prisma-preferencia-notificaciones.repository';
import { PreferenciaNotificacionesController } from './presentation/controllers/preferencia-notificaciones.controller';
import { HistorialNotificacionesRepository } from './domain/repositories/historial-notificaciones.repository';
import { AvisarNuevoEstudianteUseCase } from './application/use-cases/avisar-nuevo-estudiante.use-case';
import { RecepcionRegistroCompletadoRepository } from './domain/repositories/recepcion-registro-completado.repository';
import { PrismaRecepcionRegistroCompletadoRepository } from './infrastructure/persistence/prisma-recepcion-registro-completado.repository';
import { PrismaHistorialNotificacionesRepository } from './infrastructure/persistence/prisma-historial-notificaciones.repository';
import { HistorialNotificacionesController } from './presentation/controllers/historial-notificaciones.controller';
import { WebPushPort } from './domain/ports/web-push.port';
import { EnviosPushRepository } from './domain/repositories/envios-push.repository';
import { SuscripcionesPushRepository } from './domain/repositories/suscripciones-push.repository';
import { PrismaEnviosPushRepository } from './infrastructure/prisma-envios-push.repository';
import { PrismaSuscripcionesPushRepository } from './infrastructure/prisma-suscripciones-push.repository';
import { ProcesarEnviosPushCron } from './infrastructure/procesar-envios-push.cron';
import { WebPushAdapter } from './infrastructure/web-push.adapter';
import { SuscripcionesPushController } from './presentation/controllers/suscripciones-push.controller';

@Module({
  imports: [PrismaModule, forwardRef(() => UsersModule)],
  controllers: [
    SuscripcionesPushController,
    HistorialNotificacionesController,
    PreferenciaNotificacionesController,
  ],
  providers: [
    RolesGuard,
    ConfiguracionPush,
    RegistrarSuscripcionPushUseCase,
    EliminarSuscripcionPushUseCase,
    VerificarSuscripcionPushUseCase,
    EnviarNotificacionPushUseCase,
    ProcesarEnviosPendientesUseCase,
    RegistrarNotificacionHistorialUseCase,
    ActualizarEstadoNotificacionUseCase,
    MarcarNotificacionLeidaUseCase,
    ConsultarHistorialPropioUseCase,
    ConsultarPreferenciaNotificacionesUseCase,
    ActualizarPreferenciaNotificacionesUseCase,
    RegistrarAvisoNuevoEstudianteUseCase,
    AvisarNuevoEstudianteUseCase,
    {
      provide: RecepcionRegistroCompletadoRepository,
      useClass: PrismaRecepcionRegistroCompletadoRepository,
    },
    {
      provide: PreferenciaNotificacionesRepository,
      useClass: PrismaPreferenciaNotificacionesRepository,
    },
    {
      provide: OptOutNotificacionesRepository,
      useExisting: PreferenciaNotificacionesRepository,
    },
    {
      provide: HistorialNotificacionesRepository,
      useClass: PrismaHistorialNotificacionesRepository,
    },
    ProcesarEnviosPushCron,
    { provide: WebPushPort, useClass: WebPushAdapter },
    {
      provide: SuscripcionesPushRepository,
      useClass: PrismaSuscripcionesPushRepository,
    },
    { provide: EnviosPushRepository, useClass: PrismaEnviosPushRepository },
  ],
  // Los módulos de generación (RF-91 a RF-93, RF-158...) invocarán este caso de uso.
  exports: [
    EnviarNotificacionPushUseCase,
    RegistrarNotificacionHistorialUseCase,
    ActualizarEstadoNotificacionUseCase,
    AvisarNuevoEstudianteUseCase,
  ],
})
export class NotificacionesModule {}
