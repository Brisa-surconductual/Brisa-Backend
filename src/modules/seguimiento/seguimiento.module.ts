import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { ParametrosVigentesPort } from './application/ports/parametros-vigentes.port';
import { ActualizarParametroSeguimientoUseCase } from './application/use-cases/actualizar-parametro-seguimiento.use-case';
import { ConsultarParametrosSeguimientoUseCase } from './application/use-cases/consultar-parametros-seguimiento.use-case';
import { ParametrosSeguimientoRepository } from './domain/repositories/parametros-seguimiento.repository';
import { PrismaParametrosSeguimientoRepository } from './infrastructure/persistence/prisma-parametros-seguimiento.repository';

@Module({
  imports: [PrismaModule],
  providers: [
    PrismaParametrosSeguimientoRepository,
    {
      provide: ParametrosSeguimientoRepository,
      useExisting: PrismaParametrosSeguimientoRepository,
    },
    {
      provide: ParametrosVigentesPort,
      useExisting: PrismaParametrosSeguimientoRepository,
    },
    ConsultarParametrosSeguimientoUseCase,
    ActualizarParametroSeguimientoUseCase,
  ],
  exports: [
    ParametrosVigentesPort,
    ConsultarParametrosSeguimientoUseCase,
    ActualizarParametroSeguimientoUseCase,
  ],
})
export class SeguimientoModule {}
