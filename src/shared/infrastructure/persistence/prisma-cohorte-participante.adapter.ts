import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import {
  CohorteParticipantePort,
  type CohorteParticipante,
} from '../../application/ports/cohorte-participante.port';

type Fila = CohorteParticipante & { clave: string };

// La regla «una sola cohorte» (PARTICIPANTE_EN_OTRA_COHORTE_ACTIVA) solo cubre
// cohortes ACTIVA: por eso el filtro de estado, que deja a lo sumo una fila.
const VIGENTE = Prisma.sql`
  cp.estado IN ('ACTIVO', 'PENDIENTE_VALIDACION')
  AND cp.fecha_retiro IS NULL
  AND c.estado = 'ACTIVA'
  AND c.fecha_eliminacion IS NULL`;

@Injectable()
export class PrismaCohorteParticipanteAdapter extends CohorteParticipantePort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  porIdsUsuario(idsUsuario: readonly string[]) {
    return this.resolver(
      idsUsuario,
      (ids) => Prisma.sql`
      SELECT cp.id_usuario::text AS clave, c.id_cohorte::text, c.nombre_cohorte
      FROM administrativo.cohorte_participantes cp
      JOIN administrativo.cohortes c ON c.id_cohorte = cp.id_cohorte
      WHERE ${VIGENTE}
        AND cp.id_usuario IN (${Prisma.join(
          ids.map((id) => Prisma.sql`${id}::uuid`),
        )})`,
    );
  }

  porCodigos(codigos: readonly string[]) {
    return this.resolver(
      codigos,
      (lista) => Prisma.sql`
      SELECT s.codigo_participante AS clave, c.id_cohorte::text, c.nombre_cohorte
      FROM administrativo.seudonimos_participante s
      JOIN administrativo.cohorte_participantes cp ON cp.id_usuario = s.id_usuario
      JOIN administrativo.cohortes c ON c.id_cohorte = cp.id_cohorte
      WHERE ${VIGENTE}
        AND s.codigo_participante IN (${Prisma.join(lista)})`,
    );
  }

  private async resolver(
    claves: readonly string[],
    consulta: (unicas: string[]) => Prisma.Sql,
  ): Promise<ReadonlyMap<string, CohorteParticipante>> {
    const unicas = [...new Set(claves)];
    if (unicas.length === 0) return new Map();
    const filas = await this.prisma.$queryRaw<Fila[]>(consulta(unicas));
    // PostgreSQL devuelve los UUID en minúsculas: se responde con la clave pedida.
    const porClave = new Map(
      filas.map(({ clave, id_cohorte, nombre_cohorte }) => [
        clave.toLowerCase(),
        { id_cohorte, nombre_cohorte },
      ]),
    );
    return new Map(
      unicas.flatMap((clave) => {
        const cohorte = porClave.get(clave.toLowerCase());
        return cohorte ? [[clave, cohorte] as const] : [];
      }),
    );
  }
}
