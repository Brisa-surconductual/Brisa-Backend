import type { Provider, Type } from '@nestjs/common';
import { CsrfEnEscriturasGuard } from './guards/csrf-en-escrituras.guard';
import { RechazarIdUsuarioAjenoGuard } from './guards/rechazar-id-usuario-ajeno.guard';

/** Controladores de M-06: llegan con sus HU. */
export const GamificacionPresentationProviders: Type[] = [];

export const GamificacionGuardProviders: Provider[] = [
  CsrfEnEscriturasGuard,
  RechazarIdUsuarioAjenoGuard,
];
