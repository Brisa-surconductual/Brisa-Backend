import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  CohortesDeCronogramaPort,
  type CohorteDelCronograma,
} from '../../application/ports/cohortes-de-cronograma.port';

@Injectable()
export class PrismaCohortesDeCronogramaAdapter implements CohortesDeCronogramaPort {
  constructor(private readonly prisma: PrismaService) {}

  async obtenerPorCronogramas(
    idsCronograma: readonly string[],
  ): Promise<ReadonlyMap<string, CohorteDelCronograma>> {
    if (idsCronograma.length === 0) return new Map();
    // Solo cohortes vigentes: el índice uq_cohorte_cronograma_vigente
    // garantiza a lo sumo una por cronograma.
    const filas = await this.prisma.$queryRaw<
      { id_cronograma: string; id_cohorte: string; nombre_cohorte: string }[]
    >`
      SELECT id_cronograma::text, id_cohorte::text, nombre_cohorte
      FROM administrativo.cohortes
      WHERE fecha_eliminacion IS NULL
        AND id_cronograma IN (${Prisma.join(
          idsCronograma.map((id) => Prisma.sql`${id}::uuid`),
        )})
    `;
    return new Map(
      filas.map((fila) => [
        fila.id_cronograma,
        { idCohorte: fila.id_cohorte, nombreCohorte: fila.nombre_cohorte },
      ]),
    );
  }
}
