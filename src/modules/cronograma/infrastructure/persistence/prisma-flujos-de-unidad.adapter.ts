import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { FlujosDeUnidadPort } from '../../application/ports/flujos-de-unidad.port';
import {
  type FlujosUnidad,
  SIN_FLUJOS,
} from '../../domain/repositories/activacion-cronograma.repository';

/** Conversaciones de cada unidad; las unidades sin flujos no aparecen. */
export async function flujosDeUnidades(
  cliente: Pick<Prisma.TransactionClient, '$queryRaw'>,
  idsUnidades: string[],
): Promise<ReadonlyMap<string, FlujosUnidad>> {
  const filas = await cliente.$queryRaw<
    {
      id_unidad_temporal: string;
      publicado: boolean;
      ultimo_dia: number;
      ultimo_dia_publicado: number;
    }[]
  >`
    SELECT f.id_unidad_temporal::text AS id_unidad_temporal,
           bool_or(f.estado = 'PUBLICADO') AS publicado,
           COALESCE(MAX(n.dia_unidad), 0)::int AS ultimo_dia,
           COALESCE(MAX(n.dia_unidad) FILTER (WHERE f.estado = 'PUBLICADO'), 0)::int
             AS ultimo_dia_publicado
    FROM chat.flujo_conversacion f
    LEFT JOIN chat.nodos n ON n.id_flujo = f.id_flujo
    WHERE f.id_unidad_temporal = ANY(${idsUnidades}::uuid[])
      AND f.estado IN ('BORRADOR', 'PUBLICADO')
    GROUP BY f.id_unidad_temporal`;
  return new Map(
    filas.map((fila) => [
      fila.id_unidad_temporal,
      {
        publicado: fila.publicado,
        ultimoDia: fila.ultimo_dia,
        ultimoDiaPublicado: fila.ultimo_dia_publicado,
      },
    ]),
  );
}

@Injectable()
export class PrismaFlujosDeUnidadAdapter implements FlujosDeUnidadPort {
  constructor(private readonly prisma: PrismaService) {}

  async consultar(idUnidadTemporal: string): Promise<FlujosUnidad> {
    const flujos = await flujosDeUnidades(this.prisma, [idUnidadTemporal]);
    return flujos.get(idUnidadTemporal) ?? SIN_FLUJOS;
  }

  async usaContenido(
    idUnidadTemporal: string,
    idContenido: string,
  ): Promise<boolean> {
    const [fila] = await this.prisma.$queryRaw<{ usado: boolean }[]>`
      SELECT EXISTS (
        SELECT 1
        FROM chat.nodos n
        JOIN chat.flujo_conversacion f ON f.id_flujo = n.id_flujo
        WHERE f.id_unidad_temporal = ${idUnidadTemporal}::uuid
          AND f.estado IN ('BORRADOR', 'PUBLICADO')
          AND n.id_contenido = ${idContenido}::uuid
      ) AS usado`;
    return fila?.usado === true;
  }
}
