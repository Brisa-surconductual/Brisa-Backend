import type { Provider } from '@nestjs/common';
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
  { provide: CapituloRepository, useClass: PrismaCapituloRepository },
  {
    provide: AuditoriaAdministrativaPort,
    useClass: PrismaAuditoriaAdministrativaAdapter,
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
