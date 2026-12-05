import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  CronogramaUbicacionPort,
  type UnidadesEfectivasUsuario,
} from '../../application/ports/cronograma-ubicacion.port';

@Injectable()
export class PrismaCronogramaUbicacionAdapter implements CronogramaUbicacionPort {
  constructor(private readonly prisma: PrismaService) {}

  async unidadesEfectivasUsuario(
    idUsuario: string,
    fechaCalculo?: Date,
  ): Promise<UnidadesEfectivasUsuario> {
    const [fila] = await this.prisma.$queryRaw<UnidadesEfectivasUsuario[]>`
      SELECT EXISTS (SELECT 1 FROM cronograma.cronogramas_usuario
                     WHERE id_usuario = ${idUsuario}::uuid) AS tiene_cronograma,
        COALESCE(max(u.fin_instante) <= COALESCE(${fechaCalculo ?? null}::timestamptz, clock_timestamp()), false) AS finalizado,
        COALESCE(jsonb_agg(jsonb_build_object(
          'id_unidad_temporal', u.id_unidad_temporal,
          'fecha_inicio_efectiva', to_char(u.fecha_inicio_efectiva, 'YYYY-MM-DD'),
          'fecha_fin_efectiva', to_char(u.fecha_fin_efectiva, 'YYYY-MM-DD')
        ) ORDER BY u.inicio_instante, u.id_unidad_temporal), '[]'::jsonb) AS unidades
      FROM cronograma.fn_unidades_efectivas_usuario(${idUsuario}::uuid) u
    `;
    return fila;
  }
}
