import type { Provider } from '@nestjs/common';
import { AuditoriaAdministrativaPort } from '../../../shared/application/ports/auditoria-administrativa.port';
import { PrismaAuditoriaAdministrativaAdapter } from '../../../shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';

export const GamificacionInfrastructureProviders: Provider[] = [
  {
    provide: AuditoriaAdministrativaPort,
    useClass: PrismaAuditoriaAdministrativaAdapter,
  },
];
