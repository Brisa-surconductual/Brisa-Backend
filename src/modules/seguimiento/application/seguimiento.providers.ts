import { ActualizarParametroSeguimientoUseCase } from './use-cases/actualizar-parametro-seguimiento.use-case';
import { BarridoSesionesChatUseCase } from './use-cases/barrido-sesiones-chat.use-case';
import { ConsolidarSesionChatUseCase } from './use-cases/consolidar-sesion-chat.use-case';
import { ConsultarParametrosSeguimientoUseCase } from './use-cases/consultar-parametros-seguimiento.use-case';

export const SeguimientoApplicationProviders = [
  ActualizarParametroSeguimientoUseCase,
  BarridoSesionesChatUseCase,
  ConsolidarSesionChatUseCase,
  ConsultarParametrosSeguimientoUseCase,
];
