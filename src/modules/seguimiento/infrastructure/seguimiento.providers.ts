import { ConsumoRepository } from '../application/ports/consumo.repository';
import { IndicadoresClinicosRepository } from '../application/ports/indicadores-clinicos.repository';
import { ParametrosVigentesPort } from '../application/ports/parametros-vigentes.port';
import { ParametrosSeguimientoRepository } from '../domain/repositories/parametros-seguimiento.repository';
import { RecalcularConsumoCron } from './cron/recalcular-consumo.cron';
import { RecalcularIndicadoresClinicosCron } from './cron/recalcular-indicadores-clinicos.cron';
import { PrismaConsumoRepository } from './persistence/prisma-consumo.repository';
import { PrismaIndicadoresClinicosRepository } from './persistence/prisma-indicadores-clinicos.repository';
import { PrismaParametrosSeguimientoRepository } from './persistence/prisma-parametros-seguimiento.repository';

export const SeguimientoInfrastructureProviders = [
  { provide: ConsumoRepository, useClass: PrismaConsumoRepository },
  {
    provide: IndicadoresClinicosRepository,
    useClass: PrismaIndicadoresClinicosRepository,
  },
  PrismaParametrosSeguimientoRepository,
  {
    provide: ParametrosSeguimientoRepository,
    useExisting: PrismaParametrosSeguimientoRepository,
  },
  {
    provide: ParametrosVigentesPort,
    useExisting: PrismaParametrosSeguimientoRepository,
  },
  RecalcularConsumoCron,
  RecalcularIndicadoresClinicosCron,
];
