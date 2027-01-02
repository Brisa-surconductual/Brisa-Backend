import { GestionarMapeoNarrativoUseCase } from './use-cases/mapeo/gestionar-mapeo-narrativo.use-case';
import { GestionarContenidoCapituloUseCase } from './use-cases/capitulo/gestionar-contenido-capitulo.use-case';
import type { Provider } from '@nestjs/common';
import { ConsultaVozBrisaPort } from './ports/consulta-voz-brisa.port';
import { GestionarTextosBrisaUseCase } from './use-cases/textos/gestionar-textos-brisa.use-case';
import { GestionarRecursosBrisaUseCase } from './use-cases/recursos/gestionar-recursos-brisa.use-case';
import { ConsultaBitacoraNarrativaPort } from './ports/consulta-bitacora-narrativa.port';
import { RegistroNarrativoPort } from './ports/registro-narrativo.port';
import { ConsultarBitacoraNarrativaService } from './services/consultar-bitacora-narrativa.service';
import { RegistrarAccesoAjenoService } from './services/registrar-acceso-ajeno.service';
import { RegistrarEventoNarrativoService } from './services/registrar-evento-narrativo.service';

import { EstadoEstructuraService } from './services/estado-estructura.service';
import { CrearCapituloUseCase } from './use-cases/capitulo/crear-capitulo.use-case';
import { ListarCapitulosUseCase } from './use-cases/capitulo/listar-capitulos.use-case';
import { ActualizarCapituloUseCase } from './use-cases/capitulo/actualizar-capitulo.use-case';
import { EliminarCapituloUseCase } from './use-cases/capitulo/eliminar-capitulo.use-case';
import { ReordenarFaseUseCase } from './use-cases/capitulo/reordenar-fase.use-case';

export const GamificacionApplicationProviders: Provider[] = [
  GestionarMapeoNarrativoUseCase,

  GestionarContenidoCapituloUseCase,
  GestionarTextosBrisaUseCase,
  { provide: ConsultaVozBrisaPort, useExisting: GestionarTextosBrisaUseCase },
  GestionarRecursosBrisaUseCase,
  EstadoEstructuraService,
  CrearCapituloUseCase,
  ListarCapitulosUseCase,
  ActualizarCapituloUseCase,
  EliminarCapituloUseCase,
  ReordenarFaseUseCase,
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
