import { SessionAuthGuard } from './guards/session-auth.guard';
import { CsrfSessionGuard } from './guards/csrf-session.guard';
import { SessionScopeGuard } from './guards/session-scope.guard';
import { UsuariosController } from './controllers/usuarios.controller';
import { SesionesController } from './controllers/sesiones.controller';
import { EstadisticasProgramaController } from './controllers/estadisticas-programa.controller';

export const UsuariosPresentationProviders = [
  UsuariosController,
  SesionesController,
  EstadisticasProgramaController,
];

export const UsuariosGuardProviders = [
  SessionAuthGuard,
  CsrfSessionGuard,
  SessionScopeGuard,
];
