import { CatalogoLogrosRepository } from '../domain/repositories/catalogo-logros.repository';
import { PrismaCatalogoLogrosRepository } from './persistence/prisma-catalogo-logros.repository';
import { ConsultaMapeoNarrativoPort } from '../application/ports/consulta-mapeo-narrativo.port';
import { MapeoNarrativoRepository } from '../domain/repositories/mapeo-narrativo.repository';
import { PrismaMapeoNarrativoRepository } from './persistence/prisma-mapeo-narrativo.repository';
import { ConsultaMapeoNarrativoAdapter } from './persistence/consulta-mapeo-narrativo.adapter';
import { PrismaContenidoCapituloRepository } from './persistence/prisma-contenido-capitulo.repository';
import { ContenidoCapituloRepository } from '../domain/repositories/contenido-capitulo.repository';
import type { Provider } from '@nestjs/common';
import { TerminosNotificacionPort } from '../application/ports/terminos-notificacion.port';
import { TextosBrisaRepository } from '../domain/repositories/textos-brisa.repository';
import { M07TerminosNotificacionAdapter } from './notificaciones/m07-terminos-notificacion.adapter';
import { PrismaTextosBrisaRepository } from './persistence/prisma-textos-brisa.repository';
import {
  AlmacenamientoBrisaPort,
  ValidarArchivosBrisaPort,
} from '../application/ports/archivos-brisa.port';
import { RecursosBrisaRepository } from '../domain/repositories/recursos-brisa.repository';
import { PrismaRecursosBrisaRepository } from './persistence/prisma-recursos-brisa.repository';
import { S3AlmacenamientoBrisaAdapter } from './recursos/s3-almacenamiento-brisa.adapter';
import { ValidarArchivosBrisaAdapter } from './recursos/validar-archivos-brisa.adapter';
import { AuditoriaAdministrativaPort } from '../../../shared/application/ports/auditoria-administrativa.port';
import { PrismaAuditoriaAdministrativaAdapter } from '../../../shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';
import { ColaBitacoraPort } from '../application/ports/cola-bitacora.port';
import { BitacoraNarrativaRepository } from '../domain/repositories/bitacora-narrativa.repository';
import { EstadoPerfilNarrativoRepository } from '../domain/repositories/estado-perfil-narrativo.repository';
import { BullMqBitacoraAdapter } from './messaging/bullmq-bitacora.adapter';
import { PrismaBitacoraNarrativaRepository } from './persistence/prisma-bitacora-narrativa.repository';
import { PrismaEstadoPerfilNarrativoRepository } from './persistence/prisma-estado-perfil-narrativo.repository';

import { CapituloRepository } from '../domain/repositories/capitulo.repository';
import { PrismaCapituloRepository } from './persistence/prisma-capitulo.repository';

export const GamificacionInfrastructureProviders: Provider[] = [
  {
    provide: CatalogoLogrosRepository,
    useClass: PrismaCatalogoLogrosRepository,
  },
  ConsultaMapeoNarrativoAdapter,
  {
    provide: ConsultaMapeoNarrativoPort,
    useExisting: ConsultaMapeoNarrativoAdapter,
  },
  {
    provide: MapeoNarrativoRepository,
    useClass: PrismaMapeoNarrativoRepository,
  },

  {
    provide: ContenidoCapituloRepository,
    useClass: PrismaContenidoCapituloRepository,
  },
  {
    provide: TerminosNotificacionPort,
    useClass: M07TerminosNotificacionAdapter,
  },
  { provide: TextosBrisaRepository, useClass: PrismaTextosBrisaRepository },
  { provide: RecursosBrisaRepository, useClass: PrismaRecursosBrisaRepository },
  { provide: AlmacenamientoBrisaPort, useClass: S3AlmacenamientoBrisaAdapter },
  { provide: ValidarArchivosBrisaPort, useClass: ValidarArchivosBrisaAdapter },
  PrismaAuditoriaAdministrativaAdapter,
  { provide: CapituloRepository, useClass: PrismaCapituloRepository },
  {
    provide: AuditoriaAdministrativaPort,
    useExisting: PrismaAuditoriaAdministrativaAdapter,
  },
  {
    provide: BitacoraNarrativaRepository,
    useClass: PrismaBitacoraNarrativaRepository,
  },
  {
    provide: EstadoPerfilNarrativoRepository,
    useClass: PrismaEstadoPerfilNarrativoRepository,
  },
  { provide: ColaBitacoraPort, useClass: BullMqBitacoraAdapter },
];
