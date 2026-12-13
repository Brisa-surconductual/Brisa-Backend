import { ConsumoRepository } from '../application/ports/consumo.repository';
import { VistaCohortePort } from '../application/ports/vista-cohorte.port';
import { ConsultaSeguimientoParticipantesPort } from '../application/ports/consulta-seguimiento-participantes.port';
import { ParametrosVigentesPort } from '../application/ports/parametros-vigentes.port';
import { ParametrosSeguimientoRepository } from '../domain/repositories/parametros-seguimiento.repository';
import { RecalcularConsumoCron } from './cron/recalcular-consumo.cron';
import { ActualizarVistaCohorteCron } from './cron/actualizar-vista-cohorte.cron';
import { PrismaVistaCohorteRepository } from './persistence/prisma-vista-cohorte.repository';
import { PrismaConsultaSeguimientoParticipantesRepository } from './persistence/prisma-consulta-seguimiento-participantes.repository';
import { PrismaConsumoRepository } from './persistence/prisma-consumo.repository';
import { PrismaParametrosSeguimientoRepository } from './persistence/prisma-parametros-seguimiento.repository';

export const SeguimientoInfrastructureProviders = [
  { provide: ConsumoRepository, useClass: PrismaConsumoRepository },
  { provide: VistaCohortePort, useClass: PrismaVistaCohorteRepository },
  {
    provide: ConsultaSeguimientoParticipantesPort,
    useClass: PrismaConsultaSeguimientoParticipantesRepository,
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
  ActualizarVistaCohorteCron,
];
