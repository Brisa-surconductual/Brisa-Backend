import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { AuditoriaDiarioRepository } from '../../domain/repositories/auditoria-diario.repository';

@Injectable()
export class PrismaAuditoriaDiarioRepository implements AuditoriaDiarioRepository {
  constructor(private readonly prisma: PrismaService) {}

  // El objetivo va en id_usuario para que la supresión de RF-157 lo alcance.
  async registrarIntentoAccesoAjeno(
    idActor: string,
    idObjetivo: string | null,
  ): Promise<void> {
    await this.prisma.$executeRaw`
      INSERT INTO diario.auditoria_entradas (tipo_evento, id_actor, rol_actor, id_usuario, detalle)
      VALUES ('INTENTO_ACCESO_AJENO', ${idActor}::uuid, 'ESTUDIANTE', ${idObjetivo}::uuid,
              jsonb_build_object('modulo', 'M-02'))
    `;
  }
}
