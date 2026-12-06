import { Module } from '@nestjs/common';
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

@Module({
  controllers: [HealthController],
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
