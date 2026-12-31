import { forwardRef, Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { RolesGuard } from '../../shared/presentation/guards/role-guard';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { SosLecturaModule } from '../chat/sos-lectura.module';
import { NotificacionesApplicationProviders } from './application/notificaciones.providers';
import { EnviarNotificacionPushUseCase } from './application/use-cases/enviar-notificacion-push.use-case';
import { ActualizarEstadoNotificacionUseCase } from './application/use-cases/actualizar-estado-notificacion.use-case';
import { RegistrarNotificacionHistorialUseCase } from './application/use-cases/registrar-notificacion-historial.use-case';
import { AvisarNuevoEstudianteUseCase } from './application/use-cases/avisar-nuevo-estudiante.use-case';
import { SeleccionarMensajeUseCase } from './application/use-cases/seleccionar-mensaje.use-case';
import { MotorEnvioNotificacionUseCase } from './application/use-cases/motor-envio-notificacion.use-case';
import { SilenciarPorGraduacionUseCase } from './application/use-cases/silenciar-por-graduacion.use-case';
import { ExcluirSilenciadosUseCase } from './application/use-cases/excluir-silenciados.use-case';
import { ParametrosNotificacionModule } from './parametros-notificacion.module';
import { NotificacionesInfrastructureProviders } from './infrastructure/notificaciones.providers';
import { NotificacionesPresentationProviders } from './presentation/notificaciones.providers';
import { TotalesNotificacionesPort } from './application/ports/totales-notificaciones.port';

@Module({
  imports: [
    PrismaModule,
    forwardRef(() => UsuariosModule),
    ParametrosNotificacionModule,
    SosLecturaModule,
  ],
  controllers: [...NotificacionesPresentationProviders],
  providers: [
    RolesGuard,
    ...NotificacionesApplicationProviders,
    ...NotificacionesInfrastructureProviders,
  ],
  // Los módulos de generación (RF-91 a RF-93, RF-158...) invocarán este caso de uso.
  exports: [
    EnviarNotificacionPushUseCase,
    RegistrarNotificacionHistorialUseCase,
    ActualizarEstadoNotificacionUseCase,
    AvisarNuevoEstudianteUseCase,
    SeleccionarMensajeUseCase,
    MotorEnvioNotificacionUseCase,
    SilenciarPorGraduacionUseCase,
    ExcluirSilenciadosUseCase,
    TotalesNotificacionesPort,
  ],
})
export class NotificacionesModule {}
