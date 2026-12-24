import type { Provider, Type } from '@nestjs/common';
import { CsrfEnEscriturasGuard } from './guards/csrf-en-escrituras.guard';
import { RechazarIdUsuarioAjenoGuard } from './guards/rechazar-id-usuario-ajeno.guard';

import { CapitulosController } from './controllers/capitulos.controller';
import { GestionNarrativaRolesGuard } from './guards/gestion-narrativa-roles.guard';

/** Controladores de M-06. */
export const GamificacionPresentationProviders: Type[] = [CapitulosController];

export const GamificacionGuardProviders: Provider[] = [
  CsrfEnEscriturasGuard,
  GestionNarrativaRolesGuard,
  RechazarIdUsuarioAjenoGuard,
];
