import { Module } from '@nestjs/common';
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
import { WebPushPort } from './domain/ports/web-push.port';
import { EnviosPushRepository } from './domain/repositories/envios-push.repository';
import { SuscripcionesPushRepository } from './domain/repositories/suscripciones-push.repository';
import { PrismaEnviosPushRepository } from './infrastructure/prisma-envios-push.repository';
import { PrismaSuscripcionesPushRepository } from './infrastructure/prisma-suscripciones-push.repository';
import { ProcesarEnviosPushCron } from './infrastructure/procesar-envios-push.cron';
import { WebPushAdapter } from './infrastructure/web-push.adapter';
import { SuscripcionesPushController } from './presentation/controllers/suscripciones-push.controller';

@Module({
  imports: [PrismaModule, UsersModule],
  controllers: [SuscripcionesPushController],
  providers: [
    RolesGuard,
    ConfiguracionPush,
    RegistrarSuscripcionPushUseCase,
    EliminarSuscripcionPushUseCase,
    VerificarSuscripcionPushUseCase,
    EnviarNotificacionPushUseCase,
    ProcesarEnviosPendientesUseCase,
    ProcesarEnviosPushCron,
    { provide: WebPushPort, useClass: WebPushAdapter },
    {
      provide: SuscripcionesPushRepository,
      useClass: PrismaSuscripcionesPushRepository,
    },
    { provide: EnviosPushRepository, useClass: PrismaEnviosPushRepository },
  ],
  // Los módulos de generación (RF-91 a RF-93, RF-158...) invocarán este caso de uso.
  exports: [EnviarNotificacionPushUseCase],
})
export class NotificacionesModule {}
