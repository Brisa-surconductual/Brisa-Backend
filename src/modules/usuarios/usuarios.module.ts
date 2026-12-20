import { forwardRef, Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { UsuariosApplicationProviders } from './application/usuarios.providers';
import { UsuariosInfrastructureProviders } from './infrastructure/usuarios.providers';
import {
  UsuariosGuardProviders,
  UsuariosPresentationProviders,
} from './presentation/usuarios.providers';
import { SesionRepository } from './domain/repositories/sesion.repository';
import { SessionAuthGuard } from './presentation/guards/session-auth.guard';
import { UsuarioRepository } from './domain/repositories/user.repository';
import { SessionConfig } from './application/ports/session-config';
import { SessionCookieConfig } from './application/ports/session-cookie-config';
import { SessionTokenHasher } from './application/ports/session-token-hasher';
import { LineaBaseConsumoPort } from './application/ports/linea-base-consumo.port';
import { CsrfSessionGuard } from './presentation/guards/csrf-session.guard';
import { SessionScopeGuard } from './presentation/guards/session-scope.guard';
import { EquipoPsicologiaPort } from './application/ports/equipo-psicologia.port';

@Module({
  imports: [PrismaModule, forwardRef(() => NotificacionesModule)],
  controllers: [...UsuariosPresentationProviders],
  providers: [
    ...UsuariosApplicationProviders,
    ...UsuariosInfrastructureProviders,
    ...UsuariosGuardProviders,
  ],

  exports: [
    LineaBaseConsumoPort,
    EquipoPsicologiaPort,
    UsuarioRepository,
    SesionRepository,
    SessionAuthGuard,
    CsrfSessionGuard,
    SessionScopeGuard,
    SessionConfig,
    SessionCookieConfig,
    SessionTokenHasher,
  ],
})
export class UsuariosModule {}
