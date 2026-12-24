import { Module } from '@nestjs/common';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { GraduacionSimbolicaPort } from './application/ports/graduacion-simbolica.port';
import { M07GraduacionSimbolicaAdapter } from './infrastructure/notificaciones/m07-graduacion-simbolica.adapter';
import { PrismaModule } from '../../../prisma/prisma.module';
import { RolesGuard } from '../../shared/presentation/guards/role-guard';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { GamificacionApplicationProviders } from './application/gamificacion.providers';
import { GamificacionInfrastructureProviders } from './infrastructure/gamificacion.providers';
import {
  GamificacionGuardProviders,
  GamificacionPresentationProviders,
} from './presentation/gamificacion.providers';

/** M-06 Gamificación y storytelling. Sus rutas llegan con sus HU. */
@Module({
  imports: [NotificacionesModule, PrismaModule, UsuariosModule],
  controllers: [...GamificacionPresentationProviders],
  providers: [
    {
      provide: GraduacionSimbolicaPort,
      useClass: M07GraduacionSimbolicaAdapter,
    },
    ...GamificacionApplicationProviders,
    ...GamificacionInfrastructureProviders,
    ...GamificacionGuardProviders,
    RolesGuard,
  ],
  exports: [GraduacionSimbolicaPort],
})
export class GamificacionModule {}
