import { DatosDiarioSeguimientoPort } from '../application/ports/datos-diario-seguimiento.port';
import { AuditoriaDiarioRepository } from '../domain/repositories/auditoria-diario.repository';
import { DatosDiarioSeguimientoRepository } from '../domain/repositories/datos-diario-seguimiento.repository';
import { HistorialDiarioRepository } from '../domain/repositories/historial-diario.repository';
import { MetricasActividadDiarioRepository } from '../domain/repositories/metricas-actividad-diario.repository';
import { RegistroDiarioRepository } from '../domain/repositories/registro-diario.repository';
import { SugerenciasDiarioRepository } from '../domain/repositories/sugerencias-diario.repository';
import { DatosDiarioSeguimientoInternoAdapter } from './integration/datos-diario-seguimiento-interno.adapter';
import { BullMqMetricasActividadDiarioWorker } from './messaging/bullmq-metricas-actividad-diario.worker';
import { PrismaAuditoriaDiarioRepository } from './persistence/prisma-auditoria-diario.repository';
import { PrismaDatosDiarioSeguimientoRepository } from './persistence/prisma-datos-diario-seguimiento.repository';
import { PrismaHistorialDiarioRepository } from './persistence/prisma-historial-diario.repository';
import { PrismaMetricasActividadDiarioRepository } from './persistence/prisma-metricas-actividad-diario.repository';
import { PrismaRegistroDiarioRepository } from './persistence/prisma-registro-diario.repository';
import { PrismaSugerenciasDiarioRepository } from './persistence/prisma-sugerencias-diario.repository';

export const DiarioInfrastructureProviders = [
  {
    provide: AuditoriaDiarioRepository,
    useClass: PrismaAuditoriaDiarioRepository,
  },
  {
    provide: DatosDiarioSeguimientoRepository,
    useClass: PrismaDatosDiarioSeguimientoRepository,
  },
  {
    provide: HistorialDiarioRepository,
    useClass: PrismaHistorialDiarioRepository,
  },
  {
    provide: MetricasActividadDiarioRepository,
    useClass: PrismaMetricasActividadDiarioRepository,
  },
  {
    provide: RegistroDiarioRepository,
    useClass: PrismaRegistroDiarioRepository,
  },
  {
    provide: SugerenciasDiarioRepository,
    useClass: PrismaSugerenciasDiarioRepository,
  },
  // RF-51: contrato en proceso para M-05 (Seguimiento).
  {
    provide: DatosDiarioSeguimientoPort,
    useClass: DatosDiarioSeguimientoInternoAdapter,
  },
  BullMqMetricasActividadDiarioWorker,
];
