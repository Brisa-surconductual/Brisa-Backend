import { ConsolidacionChatPort } from '../application/ports/consolidacion-chat.port';
import { ParametrosVigentesPort } from '../application/ports/parametros-vigentes.port';
import { ParametrosSeguimientoRepository } from '../domain/repositories/parametros-seguimiento.repository';
import { BarridoSesionesChatCron } from './cron/barrido-sesiones-chat.cron';
import { ParametrosSeguimientoListener } from './messaging/parametros-seguimiento.listener';
import { SesionFinalizadaListener } from './messaging/sesion-finalizada.listener';
import { SosActivadoListener } from './messaging/sos-activado.listener';
import { PrismaConsolidacionChatRepository } from './persistence/prisma-consolidacion-chat.repository';
import { PrismaParametrosSeguimientoRepository } from './persistence/prisma-parametros-seguimiento.repository';

export const SeguimientoInfrastructureProviders = [
  {
    provide: ConsolidacionChatPort,
    useClass: PrismaConsolidacionChatRepository,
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
  BarridoSesionesChatCron,
  ParametrosSeguimientoListener,
  SesionFinalizadaListener,
  SosActivadoListener,
];
