import { MapeoNarrativoController } from './controllers/mapeo-narrativo.controller';
import { GestionMapeoGuard } from './guards/gestion-mapeo.guard';
import { ContenidoCapituloController } from './controllers/contenido-capitulo.controller';
import type { Provider, Type } from '@nestjs/common';
import {
  TextosBrisaController,
  VozBrisaController,
} from './controllers/textos-brisa.controller';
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
  MapeoNarrativoController,

  ContenidoCapituloController,
  TextosBrisaController,
  VozBrisaController,
  CapitulosController,
  RecursosBrisaController,
  IdentidadBrisaController,
];

export const GamificacionGuardProviders: Provider[] = [
  GestionMapeoGuard,
  DisenoBrisaGuard,
  CsrfEnEscriturasGuard,
  GestionNarrativaRolesGuard,
  RechazarIdUsuarioAjenoGuard,
];
