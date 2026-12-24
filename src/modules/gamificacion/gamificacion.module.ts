import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { RolesGuard } from '../../shared/presentation/guards/role-guard';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { GamificacionApplicationProviders } from './application/gamificacion.providers';
import { RegistroNarrativoPort } from './application/ports/registro-narrativo.port';
import { ConsultaBitacoraNarrativaPort } from './application/ports/consulta-bitacora-narrativa.port';
import { GamificacionInfrastructureProviders } from './infrastructure/gamificacion.providers';
import {
  GamificacionGuardProviders,
  GamificacionPresentationProviders,
} from './presentation/gamificacion.providers';

/** M-06 Gamificación y storytelling. */
@Module({
  imports: [PrismaModule, UsuariosModule, CronogramaModule],
  controllers: [...GamificacionPresentationProviders],
  providers: [
    ...GamificacionApplicationProviders,
    ...GamificacionInfrastructureProviders,
    ...GamificacionGuardProviders,
    RolesGuard,
  ],
  exports: [RegistroNarrativoPort, ConsultaBitacoraNarrativaPort],
})
export class GamificacionModule {}
