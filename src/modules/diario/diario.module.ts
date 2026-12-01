import { Module } from '@nestjs/common';
import { UsersModule } from '../usuarios/users.module';
import { ListarHistorialDiarioUseCase } from './application/use-cases/listar-historial-diario.use-case';
import { AuditoriaDiarioRepository } from './domain/repositories/auditoria-diario.repository';
import { HistorialDiarioRepository } from './domain/repositories/historial-diario.repository';
import { PrismaAuditoriaDiarioRepository } from './infrastructure/persistence/prisma-auditoria-diario.repository';
import { PrismaHistorialDiarioRepository } from './infrastructure/persistence/prisma-historial-diario.repository';
import { EntradasDiarioController } from './presentation/controllers/entradas-diario.controller';

@Module({
  imports: [UsersModule],
  controllers: [EntradasDiarioController],
  providers: [
    ListarHistorialDiarioUseCase,
    {
      provide: HistorialDiarioRepository,
      useClass: PrismaHistorialDiarioRepository,
    },
    {
      provide: AuditoriaDiarioRepository,
      useClass: PrismaAuditoriaDiarioRepository,
    },
  ],
})
export class DiarioModule {}
