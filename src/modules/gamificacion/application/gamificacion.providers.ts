import type { Provider } from '@nestjs/common';
import { ConsultaBitacoraNarrativaPort } from './ports/consulta-bitacora-narrativa.port';
import { RegistroNarrativoPort } from './ports/registro-narrativo.port';
import { ConsultarBitacoraNarrativaService } from './services/consultar-bitacora-narrativa.service';
import { RegistrarAccesoAjenoService } from './services/registrar-acceso-ajeno.service';
import { RegistrarEventoNarrativoService } from './services/registrar-evento-narrativo.service';

export const GamificacionApplicationProviders: Provider[] = [
  RegistrarAccesoAjenoService,
  {
    provide: RegistroNarrativoPort,
    useClass: RegistrarEventoNarrativoService,
  },
  {
    provide: ConsultaBitacoraNarrativaPort,
    useClass: ConsultarBitacoraNarrativaService,
  },
];
