import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from '../../../prisma/prisma.module';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { BancoMensajesModule } from '../notificaciones/banco-mensajes.module';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { ParametrosNotificacionModule } from '../notificaciones/parametros-notificacion.module';
import { SeguimientoModule } from '../seguimiento/seguimiento.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { AdministrativoApplicationProviders } from './application/administrativo.providers';
import { AuditoriaService } from './application/services/auditoria.service';
import { VerificarAccesoIndividualUseCase } from './application/use-cases/acceso-individual/verificar-acceso-individual.use-case';
import { AdministrativoInfrastructureProviders } from './infrastructure/administrativo.providers';
import {
  AdministrativoPresentationControllers,
  AdministrativoPresentationProviders,
} from './presentation/administrativo.providers';
import { GamificacionModule } from '../gamificacion/gamificacion.module';
import { PermisoIndividualGuard } from './presentation/guards/permiso-individual.guard';
import { AuditoriaGeneralInterceptor } from './presentation/interceptors/auditoria-general.interceptor';
import { SoloLecturaParticipantesMiddleware } from './presentation/middleware/solo-lectura-participantes.middleware';

@Module({
  imports: [
    PrismaModule,
    UsuariosModule,
    CronogramaModule,
    SeguimientoModule,
    BancoMensajesModule,
    NotificacionesModule,
    ParametrosNotificacionModule,
    GamificacionModule,
  ],
  controllers: [...AdministrativoPresentationControllers],
  providers: [
    ...AdministrativoApplicationProviders,
    ...AdministrativoInfrastructureProviders,
    ...AdministrativoPresentationProviders,
    // RF-123: toda escritura con sesión, de cualquier módulo, va a la bitácora.
    { provide: APP_INTERCEPTOR, useClass: AuditoriaGeneralInterceptor },
  ],
  exports: [
    AuditoriaService,
    PermisoIndividualGuard,
    VerificarAccesoIndividualUseCase,
  ],
})
export class AdministrativoModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(SoloLecturaParticipantesMiddleware)
      .forRoutes({ path: '{*ruta}', method: RequestMethod.ALL });
  }
}
