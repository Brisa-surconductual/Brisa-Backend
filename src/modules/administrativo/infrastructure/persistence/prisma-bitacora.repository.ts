import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { BitacoraRepository } from '../../application/ports/auditoria.port';
import type { RegistroAuditoria } from '../../domain/entities/auditoria/registro-auditoria.entity';
import {
  actorBitacora,
  type EntradaBitacora,
} from '../../domain/results/entrada-bitacora';

type FilaBitacora = Omit<EntradaBitacora, 'actor'> & {
  actor_rol: string | null;
  actor_correo: string | null;
  actor_codigo: string | null;
};

@Injectable()
export class PrismaBitacoraRepository implements BitacoraRepository {
  constructor(private readonly prisma: PrismaService) {}

  enTransaccion<T>(
    operacion: (tx: Prisma.TransactionClient) => Promise<T>,
    aislamiento?: Prisma.TransactionIsolationLevel,
  ): Promise<T> {
    return this.prisma.$transaction(operacion, { isolationLevel: aislamiento });
  }

  async insertar(
    tx: Prisma.TransactionClient,
    registro: RegistroAuditoria,
    diferido: boolean,
  ): Promise<void> {
    const conflicto = diferido
      ? Prisma.sql`ON CONFLICT (id_auditoria) DO NOTHING`
      : Prisma.empty;
    await tx.$executeRaw`
      INSERT INTO administrativo.bitacora_auditoria (
        id_auditoria, id_usuario_administrativo, id_sesion, accion, recurso_afectado,
        id_recurso, id_participante, direccion_ip, marca_temporal, estado_accion, severidad,
        registrado_diferido, detalle
      ) VALUES (
        ${registro.id_auditoria}::uuid, ${registro.idUsuario}::uuid, ${registro.idSesion}::uuid,
        ${registro.accion}::administrativo.accion_admin_enum, ${registro.recurso_afectado},
        ${registro.id_recurso}::uuid, ${registro.id_participante ?? null}::uuid,
        ${registro.direccionIp}, ${registro.marca_temporal}::timestamptz,
        ${registro.estado_accion}::administrativo.estado_accion_enum,
        COALESCE(${registro.severidad ?? null}::administrativo.severidad_auditoria_enum, 'BAJA'),
        ${diferido},
        ${JSON.stringify(registro.detalle ?? {})}::jsonb
      ) ${conflicto}
    `;
  }

  async listar(
    tx: Prisma.TransactionClient,
    cursor: string | null,
    limite: number,
  ): Promise<EntradaBitacora[]> {
    const desde =
      cursor === null
        ? Prisma.empty
        : Prisma.sql`
      WHERE (b.marca_temporal, b.id_auditoria) < (
        SELECT marca_temporal, id_auditoria FROM administrativo.bitacora_auditoria
        WHERE id_auditoria = ${cursor}::uuid
      )`;
    // El actor sale en la misma consulta. El seudónimo se lee sin
    // fn_obtener_codigo_participante, que lo crearía: una consulta no escribe.
    const filas = await tx.$queryRaw<FilaBitacora[]>`
      SELECT b.id_auditoria, b.accion::text AS accion, b.recurso_afectado, b.id_recurso,
             b.direccion_ip, b.marca_temporal, b.estado_accion::text AS estado_accion,
             u.rol::text AS actor_rol, u.correo_electronico AS actor_correo,
             s.codigo_participante AS actor_codigo
      FROM administrativo.bitacora_auditoria b
      LEFT JOIN usuario.usuarios u ON u.id_usuario = b.id_usuario_administrativo
      LEFT JOIN administrativo.seudonimos_participante s
             ON s.id_usuario = u.id_usuario AND u.rol = 'ESTUDIANTE'
      ${desde}
      ORDER BY b.marca_temporal DESC, b.id_auditoria DESC
      LIMIT ${limite}
    `;
    return filas.map(
      ({ actor_rol, actor_correo, actor_codigo, ...entrada }) => ({
        ...entrada,
        actor: actorBitacora({
          rol: actor_rol,
          correo: actor_correo,
          codigo: actor_codigo,
        }),
      }),
    );
  }
}
