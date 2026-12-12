import { ConsolidacionChatPort } from '../application/ports/consolidacion-chat.port';
import { BarridoSesionesChatCron } from './cron/barrido-sesiones-chat.cron';
import { SesionFinalizadaListener } from './messaging/sesion-finalizada.listener';
import { SosActivadoListener } from './messaging/sos-activado.listener';
import { PrismaConsolidacionChatRepository } from './persistence/prisma-consolidacion-chat.repository';

export const SeguimientoInfrastructureProviders = [
  {
    provide: ConsolidacionChatPort,
    useClass: PrismaConsolidacionChatRepository,
  },
  BarridoSesionesChatCron,
  SesionFinalizadaListener,
  SosActivadoListener,
];
