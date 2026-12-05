import { Module } from '@nestjs/common';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { ProcesarMetricasDiarioUseCase } from './application/use-cases/procesar-metricas-diario.use-case';
import { PrismaModule } from '../../../prisma/prisma.module';
import { MetricasActividadDiarioPort } from './application/ports/metricas-actividad-diario.port';
import { ConsultarMetricasActividadDiarioUseCase } from './application/use-cases/consultar-metricas-actividad-diario.use-case';
import { MetricasActividadDiarioRepository } from './domain/repositories/metricas-actividad-diario.repository';
import { BullMqMetricasActividadDiarioWorker } from './infrastructure/messaging/bullmq-metricas-actividad-diario.worker';
import { PrismaMetricasActividadDiarioRepository } from './infrastructure/persistence/prisma-metricas-actividad-diario.repository';

@Module({
  imports: [PrismaModule, CronogramaModule],
  providers: [
    ConsultarMetricasActividadDiarioUseCase,
    ProcesarMetricasDiarioUseCase,
    {
      provide: MetricasActividadDiarioPort,
      useExisting: ConsultarMetricasActividadDiarioUseCase,
    },
    {
      provide: MetricasActividadDiarioRepository,
      useClass: PrismaMetricasActividadDiarioRepository,
    },
    BullMqMetricasActividadDiarioWorker,
  ],
  exports: [MetricasActividadDiarioPort],
})
export class DiarioMetricasModule {}
