import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { EstadoSosPort } from './application/ports/estado-sos.port';
import { PrismaEstadoSosAdapter } from './infrastructure/persistence/prisma-estado-sos.adapter';

/** Contrato de lectura de SOS sin dependencias de usuarios ni del motor de envío. */
@Module({
  imports: [PrismaModule],
  providers: [{ provide: EstadoSosPort, useClass: PrismaEstadoSosAdapter }],
  exports: [EstadoSosPort],
})
export class SosLecturaModule {}
