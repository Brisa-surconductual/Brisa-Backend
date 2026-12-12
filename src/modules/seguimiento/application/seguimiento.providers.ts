import { BarridoSesionesChatUseCase } from './use-cases/barrido-sesiones-chat.use-case';
import { ConsolidarSesionChatUseCase } from './use-cases/consolidar-sesion-chat.use-case';

export const SeguimientoApplicationProviders = [
  BarridoSesionesChatUseCase,
  ConsolidarSesionChatUseCase,
];
