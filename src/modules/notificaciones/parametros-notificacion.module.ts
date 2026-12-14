import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { GestionarParametrosNotificacionUseCase } from './application/use-cases/gestionar-parametros-notificacion.use-case';
import { ParametrosNotificacionRepository } from './domain/repositories/parametros-notificacion.repository';
import { PrismaParametrosNotificacionRepository } from './infrastructure/prisma-parametros-notificacion.repository';

/* Configuración de envío (RF-87 a RF-89), separada de la entrega push. */
@Module({
  imports: [PrismaModule],
  providers: [
    GestionarParametrosNotificacionUseCase,
    {
      provide: ParametrosNotificacionRepository,
      useClass: PrismaParametrosNotificacionRepository,
    },
  ],
  exports: [GestionarParametrosNotificacionUseCase],
})
export class ParametrosNotificacionModule {}
