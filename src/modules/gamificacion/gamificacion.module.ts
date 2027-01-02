import { Module } from '@nestjs/common';
import { BancoMensajesModule } from '../notificaciones/banco-mensajes.module';
import { ConsultaLogrosNarrativosPort } from './application/ports/consulta-logros-narrativos.port';
import { ConsultaMapeoNarrativoPort } from './application/ports/consulta-mapeo-narrativo.port';
import { ConsultaVozBrisaPort } from './application/ports/consulta-voz-brisa.port';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { GraduacionSimbolicaPort } from './application/ports/graduacion-simbolica.port';
import { M07GraduacionSimbolicaAdapter } from './infrastructure/notificaciones/m07-graduacion-simbolica.adapter';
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
  imports: [
    PrismaModule,
    UsuariosModule,
    CronogramaModule,
    NotificacionesModule,
    BancoMensajesModule,
  ],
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
  exports: [
    RegistroNarrativoPort,
    ConsultaBitacoraNarrativaPort,
    ConsultaVozBrisaPort,
    ConsultaMapeoNarrativoPort,
    ConsultaLogrosNarrativosPort,
  ],
})
export class GamificacionModule {}
