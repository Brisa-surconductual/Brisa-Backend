import { applyDecorators, UseGuards } from '@nestjs/common';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { AlcanceSesion } from '../../../usuarios/domain/enums/alcance-sesion.enum';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { AlcancesSesion } from '../../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../usuarios/presentation/guards/session-scope.guard';
import { CsrfEnEscriturasGuard } from '../guards/csrf-en-escrituras.guard';
import { GestionNarrativaRolesGuard } from '../guards/gestion-narrativa-roles.guard';

/** Acceso del personal a la preparación de la historia (RF-105). */
export const AccesoGestionNarrativa = () =>
  applyDecorators(
    AlcancesSesion(AlcanceSesion.COMPLETA),
    Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI),
    UseGuards(
      SessionAuthGuard,
      SessionScopeGuard,
      GestionNarrativaRolesGuard,
      CsrfEnEscriturasGuard,
    ),
  );
