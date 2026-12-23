import type { Provider } from '@nestjs/common';
import { RegistrarAccesoAjenoService } from './services/registrar-acceso-ajeno.service';

export const GamificacionApplicationProviders: Provider[] = [
  RegistrarAccesoAjenoService,
];
