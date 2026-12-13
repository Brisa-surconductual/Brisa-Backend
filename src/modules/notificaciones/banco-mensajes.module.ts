import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { GestionarBancoMensajesUseCase } from './application/use-cases/gestionar-banco-mensajes.use-case';
import { BancoMensajesRepository } from './domain/repositories/banco-mensajes.repository';
import { PrismaBancoMensajesRepository } from './infrastructure/prisma-banco-mensajes.repository';

/*
 * Banco de mensajes (RF-84 a RF-86), separado de la entrega push: quien solo
 * administra contenido (M08) no carga el servicio de envío.
 */
@Module({
  imports: [PrismaModule],
  providers: [
    GestionarBancoMensajesUseCase,
    {
      provide: BancoMensajesRepository,
      useClass: PrismaBancoMensajesRepository,
    },
  ],
  exports: [GestionarBancoMensajesUseCase],
})
export class BancoMensajesModule {}
