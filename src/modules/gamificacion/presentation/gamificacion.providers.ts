import type { Provider, Type } from '@nestjs/common';
import {
  IdentidadBrisaController,
  RecursosBrisaController,
} from './controllers/recursos-brisa.controller';
import { DisenoBrisaGuard } from './guards/diseno-brisa.guard';
import { CsrfEnEscriturasGuard } from './guards/csrf-en-escrituras.guard';
import { RechazarIdUsuarioAjenoGuard } from './guards/rechazar-id-usuario-ajeno.guard';

import { CapitulosController } from './controllers/capitulos.controller';
import { GestionNarrativaRolesGuard } from './guards/gestion-narrativa-roles.guard';

/** Controladores de M-06. */
export const GamificacionPresentationProviders: Type[] = [
  CapitulosController,
  RecursosBrisaController,
  IdentidadBrisaController,
];

export const GamificacionGuardProviders: Provider[] = [
  DisenoBrisaGuard,
  CsrfEnEscriturasGuard,
  GestionNarrativaRolesGuard,
  RechazarIdUsuarioAjenoGuard,
];
