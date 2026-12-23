import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ScheduleModule } from '@nestjs/schedule';
import { CronogramaModule } from './modules/cronograma/cronograma.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ChatModule } from './modules/chat/chat.module';
import { AdministrativoModule } from './modules/administrativo/administrativo.module';
import { DiarioModule } from './modules/diario/diario.module';
import { NotificacionesModule } from './modules/notificaciones/notificaciones.module';
import { SeguimientoModule } from './modules/seguimiento/seguimiento.module';
import { GamificacionModule } from './modules/gamificacion/gamificacion.module';
// TEMPORAL: feedback de los demos, fuera del monolito modular.
import { DemoFeedbackModule } from './demo-feedback/demo-feedback.module';
import { HealthController } from './shared/presentation/controllers/health.controller';
import {
  CONTRATOS_EXCEPCIONES,
  ExcepcionesGlobalFilter,
} from './shared/presentation/filters/excepciones-global.filter';
import { serializarExcepcionAdministrativo } from './modules/administrativo/presentation/filters/contrato-excepciones';
import { serializarExcepcionChat } from './modules/chat/presentation/filters/contrato-excepciones';
import { serializarExcepcionGamificacion } from './modules/gamificacion/presentation/filters/contrato-excepciones';
import { serializarExcepcionCronograma } from './modules/cronograma/presentation/filters/contrato-excepciones';
import { serializarExcepcionUsuarios } from './modules/usuarios/presentation/filters/contrato-excepciones';

@Module({
  controllers: [HealthController],
  providers: [
    {
      provide: CONTRATOS_EXCEPCIONES,
      useValue: [
        serializarExcepcionAdministrativo,
        serializarExcepcionChat,
        serializarExcepcionCronograma,
        serializarExcepcionGamificacion,
        serializarExcepcionUsuarios,
      ],
    },
    { provide: APP_FILTER, useClass: ExcepcionesGlobalFilter },
  ],
  imports: [
    UsuariosModule,
    PrismaModule,
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot({ global: true }),
    CronogramaModule,
    ChatModule,
    AdministrativoModule,
    DiarioModule,
    NotificacionesModule,
    SeguimientoModule,
    GamificacionModule,
    DemoFeedbackModule,
  ],
})
export class AppModule {}
