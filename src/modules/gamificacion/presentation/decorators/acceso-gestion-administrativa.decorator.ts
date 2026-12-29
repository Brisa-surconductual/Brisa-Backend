import {
  applyDecorators,
  UseGuards,
  type CanActivate,
  type Type,
} from '@nestjs/common';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { SinAuditoriaGeneral } from '../../../../shared/presentation/decorators/sin-auditoria-general.decorator';
import { AlcanceSesion } from '../../../usuarios/domain/enums/alcance-sesion.enum';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { AlcancesSesion } from '../../../usuarios/presentation/decorators/alcances-sesion.decorator';
import { PermitirDisenoBrisa } from '../../../usuarios/presentation/decorators/permitir-diseno-brisa.decorator';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../usuarios/presentation/guards/session-scope.guard';
import { CsrfEnEscriturasGuard } from '../guards/csrf-en-escrituras.guard';

/** Identifica la sesión de Diseño para registrar su denegación antes de entrar al controlador. */
export function AccesoGestionAdministrativa(guard: Type<CanActivate>) {
  return applyDecorators(
    SinAuditoriaGeneral(),
    AlcancesSesion(AlcanceSesion.COMPLETA),
    Roles(Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI),
    PermitirDisenoBrisa(),
    UseGuards(
      SessionAuthGuard,
      SessionScopeGuard,
      guard,
      CsrfEnEscriturasGuard,
    ),
  );
}
