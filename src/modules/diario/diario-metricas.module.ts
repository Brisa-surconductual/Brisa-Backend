import { Module } from '@nestjs/common';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { ProcesarMetricasDiarioUseCase } from './application/use-cases/procesar-metricas-diario.use-case';
import { PrismaModule } from '../../../prisma/prisma.module';
import { MetricasActividadDiarioPort } from './application/ports/metricas-actividad-diario.port';
import { ConsultarMetricasActividadDiarioUseCase } from './application/use-cases/consultar-metricas-actividad-diario.use-case';
import { MetricasActividadDiarioRepository } from './domain/repositories/metricas-actividad-diario.repository';
import { BullMqMetricasActividadDiarioWorker } from './infrastructure/messaging/bullmq-metricas-actividad-diario.worker';
import { PrismaMetricasActividadDiarioRepository } from './infrastructure/persistence/prisma-metricas-actividad-diario.repository';

import { ConsultarDatosDiarioSeguimientoUseCase } from './application/use-cases/consultar-datos-diario-seguimiento.use-case';
import { DatosDiarioSeguimientoRepository } from './domain/repositories/datos-diario-seguimiento.repository';
import { PrismaDatosDiarioSeguimientoRepository } from './infrastructure/persistence/prisma-datos-diario-seguimiento.repository';
import { DiarioSeguimientoController } from './presentation/diario-seguimiento.controller';
import { DatosDiarioSeguimientoPort } from './application/ports/datos-diario-seguimiento.port';
import { DatosDiarioSeguimientoInternoAdapter } from './infrastructure/integration/datos-diario-seguimiento-interno.adapter';

@Module({
  controllers: [DiarioSeguimientoController],
  imports: [PrismaModule, CronogramaModule],
  providers: [
    ConsultarMetricasActividadDiarioUseCase,
    ConsultarDatosDiarioSeguimientoUseCase,
    {
      provide: DatosDiarioSeguimientoRepository,
      useClass: PrismaDatosDiarioSeguimientoRepository,
    },
    // RF-51: contrato en proceso para M-05 (Seguimiento).
    {
      provide: DatosDiarioSeguimientoPort,
      useClass: DatosDiarioSeguimientoInternoAdapter,
    },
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
  exports: [MetricasActividadDiarioPort, DatosDiarioSeguimientoPort],
})
export class DiarioMetricasModule {}
