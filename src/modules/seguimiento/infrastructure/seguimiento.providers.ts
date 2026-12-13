import { ConsumoRepository } from '../application/ports/consumo.repository';
import { ParametrosVigentesPort } from '../application/ports/parametros-vigentes.port';
import { ParametrosSeguimientoRepository } from '../domain/repositories/parametros-seguimiento.repository';
import { RecalcularConsumoCron } from './cron/recalcular-consumo.cron';
import { PrismaConsumoRepository } from './persistence/prisma-consumo.repository';
import { PrismaParametrosSeguimientoRepository } from './persistence/prisma-parametros-seguimiento.repository';

export const SeguimientoInfrastructureProviders = [
  { provide: ConsumoRepository, useClass: PrismaConsumoRepository },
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
];
