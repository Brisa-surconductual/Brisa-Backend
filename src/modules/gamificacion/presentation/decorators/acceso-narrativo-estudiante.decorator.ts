import { applyDecorators, UseGuards } from '@nestjs/common';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { AlcanceSesion } from '../../../usuarios/domain/enums/alcance-sesion.enum';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { AlcancesSesion } from '../../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../usuarios/presentation/guards/session-scope.guard';
import { CsrfEnEscriturasGuard } from '../guards/csrf-en-escrituras.guard';
import { RechazarIdUsuarioAjenoGuard } from '../guards/rechazar-id-usuario-ajeno.guard';

/** Acceso a las rutas de M-06 del estudiante (RF-118): solo su propia historia. */
export const AccesoNarrativoEstudiante = () =>
  applyDecorators(
    AlcancesSesion(AlcanceSesion.COMPLETA),
    Roles(Rol.ESTUDIANTE),
    UseGuards(
      SessionAuthGuard,
      SessionScopeGuard,
      RolesGuard,
      CsrfEnEscriturasGuard,
      RechazarIdUsuarioAjenoGuard,
    ),
  );
