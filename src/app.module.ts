import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { UsersModule } from './modules/usuarios/users.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ScheduleModule } from '@nestjs/schedule';
import { CronogramaModule } from './modules/cronograma/cronograma.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ChatModule } from './modules/chat/chat.module';
import { AdministrativoModule } from './modules/administrativo/administrativo.module';
import { DiarioModule } from './modules/diario/diario.module';
import { DiarioMetricasModule } from './modules/diario/diario-metricas.module';
import { DiarioRegistroModule } from './modules/diario/diario-registro.module';
import { DiarioSugerenciasModule } from './modules/diario/diario-sugerencias.module';
// TEMPORAL: feedback de los demos, fuera del monolito modular.
import { DemoFeedbackModule } from './demo-feedback/demo-feedback.module';
import { HealthController } from './shared/presentation/controllers/health.controller';
import {
  CONTRATOS_EXCEPCIONES,
  ExcepcionesGlobalFilter,
} from './shared/presentation/filters/excepciones-global.filter';
import { serializarExcepcionAdministrativo } from './modules/administrativo/presentation/filters/contrato-excepciones';
import { serializarExcepcionChat } from './modules/chat/presentation/filters/contrato-excepciones';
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
        serializarExcepcionUsuarios,
      ],
    },
    { provide: APP_FILTER, useClass: ExcepcionesGlobalFilter },
  ],
  imports: [
    UsersModule,
    PrismaModule,
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot({ global: true }),
    CronogramaModule,
    ChatModule,
    AdministrativoModule,
    DiarioModule,
    DiarioMetricasModule,
    DiarioRegistroModule,
    DiarioSugerenciasModule,
    DemoFeedbackModule,
  ],
})
export class AppModule {}
