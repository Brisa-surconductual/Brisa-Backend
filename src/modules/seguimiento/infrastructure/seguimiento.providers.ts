import { ConsumoRepository } from '../application/ports/consumo.repository';
import { AdherenciaRepository } from '../application/ports/adherencia.repository';
import {
  FuenteDiarioPort,
  ProgresionNarrativaPort,
  SesionesProgramadasPort,
  TasaAperturaPort,
} from '../application/ports/fuentes-adherencia.port';
import { ParametrosVigentesPort } from '../application/ports/parametros-vigentes.port';
import { ParametrosSeguimientoRepository } from '../domain/repositories/parametros-seguimiento.repository';
import { RecalcularConsumoCron } from './cron/recalcular-consumo.cron';
import { RecalcularAdherenciaCron } from './cron/recalcular-adherencia.cron';
import {
  FuenteDiarioRf51Adapter,
  ProgresionNarrativaNoDisponibleAdapter,
  SesionesProgramadasCronogramaAdapter,
  TasaAperturaNoDisponibleAdapter,
} from './integration/fuentes-adherencia.adapter';
import { PrismaAdherenciaRepository } from './persistence/prisma-adherencia.repository';
import { PrismaConsumoRepository } from './persistence/prisma-consumo.repository';
import { PrismaParametrosSeguimientoRepository } from './persistence/prisma-parametros-seguimiento.repository';

export const SeguimientoInfrastructureProviders = [
  { provide: ConsumoRepository, useClass: PrismaConsumoRepository },
  { provide: AdherenciaRepository, useClass: PrismaAdherenciaRepository },
  { provide: FuenteDiarioPort, useClass: FuenteDiarioRf51Adapter },
  {
    provide: SesionesProgramadasPort,
    useClass: SesionesProgramadasCronogramaAdapter,
  },
  {
    provide: ProgresionNarrativaPort,
    useClass: ProgresionNarrativaNoDisponibleAdapter,
  },
  { provide: TasaAperturaPort, useClass: TasaAperturaNoDisponibleAdapter },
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
  RecalcularAdherenciaCron,
];
