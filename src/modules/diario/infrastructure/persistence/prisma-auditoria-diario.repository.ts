import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { AuditoriaDiarioRepository } from '../../domain/repositories/auditoria-diario.repository';

@Injectable()
export class PrismaAuditoriaDiarioRepository implements AuditoriaDiarioRepository {
  constructor(private readonly prisma: PrismaService) {}

  async registrarIntentoAccesoAjeno(idActor: string): Promise<void> {
    await this.prisma.$executeRaw`
      INSERT INTO diario.auditoria_entradas (tipo_evento, id_actor, rol_actor)
      VALUES ('INTENTO_ACCESO_AJENO', ${idActor}::uuid, 'ESTUDIANTE')
    `;
  }
}
