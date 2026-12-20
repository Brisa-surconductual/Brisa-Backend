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
          'fecha_fin_efectiva', to_char(u.fecha_fin_efectiva, 'YYYY-MM-DD'),
          -- Date guarda milisegundos: se redondea hacia arriba para que la
          -- aplicación no dé por terminada una unidad que la base aún ve vigente.
          'inicio_instante', date_trunc('milliseconds', u.inicio_instante + interval '999 microseconds'),
          'fin_instante', date_trunc('milliseconds', u.fin_instante + interval '999 microseconds')
        ) ORDER BY u.inicio_instante, u.id_unidad_temporal), '[]'::jsonb) AS unidades
      FROM cronograma.fn_unidades_efectivas_usuario(${idUsuario}::uuid) u
    `;
    return {
      ...fila,
      unidades: fila.unidades.map((u) => ({
        ...u,
        inicio_instante: new Date(u.inicio_instante),
        fin_instante: new Date(u.fin_instante),
      })),
    };
  }
}
