import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { CronogramaApplicationProviders } from './application/cronograma.providers';
import { InicializarCronogramaUsuarioUseCase } from './application/use-cases/cronograma/inicializar-cronograma-usuario.use-case';
import { CronogramaInfrastructureProviders } from './infrastructure/cronograma.providers';
import { CronogramaPresentationProviders } from './presentation/cronograma.providers';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { RolesGuard } from '../../shared/presentation/guards/role-guard';
import { AutorizarConsumoEventoContenidoService } from './application/service/autorizar-consumo-evento-contenido.service';
import { CalcularUbicacionTemporalUsuarioUseCase } from './application/use-cases/cronograma/calcular-ubicacion-temporal-usuario.use-case';
import { ModuloInternoAuthGuard } from './presentation/guards/modulo-interno-auth.guard';
import { ConsultaContenidoVigentePort } from './application/ports/consulta-contenido-vigente.port';
import { UnidadesTemporalesChatPort } from './application/ports/unidades-temporales-chat.port';
import { PrismaUnidadesTemporalesChatAdapter } from './infrastructure/persistence/prisma-unidades-temporales-chat.adapter';
import { CronogramaUbicacionPort } from './application/ports/cronograma-ubicacion.port';
import { PrismaCronogramaUbicacionAdapter } from './infrastructure/persistence/prisma-cronograma-ubicacion.adapter';
import { CronogramaPort } from './application/ports/cronograma.port';
import { PrismaCronogramaCohorteAdapter } from './infrastructure/persistence/prisma-cronograma-cohorte.adapter';
import { UnidadVigenteDiarioPort } from './application/ports/unidad-vigente-diario.port';
import { PrismaUnidadVigenteDiarioAdapter } from './infrastructure/persistence/prisma-unidad-vigente-diario.adapter';
import { GuiasDiarioPort } from './application/ports/guias-diario.port';
import { PrismaGuiasDiarioAdapter } from './infrastructure/persistence/prisma-guias-diario.adapter';
import { S3_CLIENT } from './infrastructure/storage/s3-client.provider';

import { UnidadesConHistoriaPort } from './application/ports/unidades-con-historia.port';

@Module({
  imports: [PrismaModule, UsuariosModule],

  controllers: [...CronogramaPresentationProviders],
  providers: [
    ...CronogramaApplicationProviders,
    ...CronogramaInfrastructureProviders,
    RolesGuard,
    ModuloInternoAuthGuard,
    {
      provide: CronogramaUbicacionPort,
      useClass: PrismaCronogramaUbicacionAdapter,
    },
    { provide: CronogramaPort, useClass: PrismaCronogramaCohorteAdapter },
    {
      provide: UnidadVigenteDiarioPort,
      useClass: PrismaUnidadVigenteDiarioAdapter,
    },
    {
      provide: UnidadesTemporalesChatPort,
      useClass: PrismaUnidadesTemporalesChatAdapter,
    },
    { provide: GuiasDiarioPort, useClass: PrismaGuiasDiarioAdapter },
  ],

  exports: [
    ModuloInternoAuthGuard,
    S3_CLIENT,
    InicializarCronogramaUsuarioUseCase,
    AutorizarConsumoEventoContenidoService,
    CalcularUbicacionTemporalUsuarioUseCase,
    ConsultaContenidoVigentePort,
    UnidadesTemporalesChatPort,
    CronogramaPort,
    CronogramaUbicacionPort,
    UnidadVigenteDiarioPort,
    GuiasDiarioPort,
    UnidadesConHistoriaPort,
  ],
})
export class CronogramaModule {}
