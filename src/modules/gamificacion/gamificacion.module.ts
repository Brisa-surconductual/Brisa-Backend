import { Module } from '@nestjs/common';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { GraduacionSimbolicaPort } from './application/ports/graduacion-simbolica.port';
import { M07GraduacionSimbolicaAdapter } from './infrastructure/notificaciones/m07-graduacion-simbolica.adapter';

/** M-06 Gamificación y storytelling. Sus proveedores llegan con sus HU. */
@Module({
  imports: [NotificacionesModule],
  providers: [
    {
      provide: GraduacionSimbolicaPort,
      useClass: M07GraduacionSimbolicaAdapter,
    },
  ],
  exports: [GraduacionSimbolicaPort],
})
export class GamificacionModule {}
