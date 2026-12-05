import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  CronogramaPort,
  type CronogramaParaAsociar,
} from '../../application/ports/cronograma.port';
import type { EstadoCronograma } from '../../domain/enums/estado-cronograma.enum';

@Injectable()
export class PrismaCronogramaCohorteAdapter implements CronogramaPort {
  async obtenerParaAsociar(
    tx: Prisma.TransactionClient,
    idCronograma: string,
  ): Promise<CronogramaParaAsociar | null> {
    // Mantiene vigentes estado y es_base hasta confirmar la escritura de la cohorte.
    const [cronograma] = await tx.$queryRaw<
      {
        nombre: string;
        estado: EstadoCronograma;
        es_base: boolean;
        inicio_plantilla: string | null;
        fin_plantilla: string | null;
      }[]
    >`
      SELECT c.nombre_cronograma AS nombre, c.estado::text AS estado, c.es_base,
        (SELECT to_char(min(u.fecha_inicio), 'YYYY-MM-DD') FROM cronograma.unidades_temporales u
          WHERE u.id_cronograma = c.id_cronograma) AS inicio_plantilla,
        (SELECT to_char(max(u.fecha_fin), 'YYYY-MM-DD') FROM cronograma.unidades_temporales u
          WHERE u.id_cronograma = c.id_cronograma) AS fin_plantilla
      FROM cronograma.cronogramas c
      WHERE c.id_cronograma = ${idCronograma}::uuid
      FOR SHARE OF c
    `;
    return cronograma
      ? {
          nombre: cronograma.nombre,
          estado: cronograma.estado,
          esBase: cronograma.es_base,
          inicioPlantilla: cronograma.inicio_plantilla,
          finPlantilla: cronograma.fin_plantilla,
        }
      : null;
  }

  async listarIdsUnidadesEnOrden(
    tx: Prisma.TransactionClient,
    idCronograma: string,
  ): Promise<string[]> {
    const unidades = await tx.unidades_temporales.findMany({
      where: { id_cronograma: idCronograma },
      orderBy: { orden_unidad: 'asc' },
      select: { id_unidad_temporal: true },
    });
    return unidades.map(({ id_unidad_temporal }) => id_unidad_temporal);
  }
}
