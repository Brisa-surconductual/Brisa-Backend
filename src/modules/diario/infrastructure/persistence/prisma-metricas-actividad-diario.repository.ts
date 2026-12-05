import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  MetricasActividadDiarioRepository,
  type EventoEntradaRegistrada,
  type EventoOutboxDiario,
} from '../../domain/repositories/metricas-actividad-diario.repository';
import type { MetricasActividadDiario } from '../../domain/results/metricas-actividad-diario';

type FilaMetricas = Omit<MetricasActividadDiario, 'marca_temporal_calculo'> & {
  marca_temporal_calculo: Date;
};

@Injectable()
export class PrismaMetricasActividadDiarioRepository implements MetricasActividadDiarioRepository {
  constructor(private readonly prisma: PrismaService) {}

  async obtener(
    idUsuario: string,
    fechaCalculo?: Date,
  ): Promise<MetricasActividadDiario> {
    const [fila] = await this.prisma.$queryRaw<FilaMetricas[]>`
      SELECT m.total_dias_activos, m.racha_activa, m.racha_maxima_historica,
        to_char(m.fecha_ultimo_dia_activo, 'YYYY-MM-DD') AS fecha_ultimo_dia_activo,
        m.marca_temporal_calculo, m.calculo_completo, m.version_metricas
      FROM diario.obtener_metricas_actividad(
        ${idUsuario}::uuid, COALESCE(${fechaCalculo ?? null}::timestamptz, clock_timestamp())
      ) m
    `;
    return {
      ...fila,
      marca_temporal_calculo: fila.marca_temporal_calculo.toISOString(),
    };
  }

  async listarPendientes(
    limite: number,
    maxIntentos: number,
  ): Promise<EventoOutboxDiario[]> {
    const filas = await this.prisma.$queryRaw<
      (EventoEntradaRegistrada & { id_evento: bigint })[]
    >`
      SELECT id_evento, tipo_evento::text AS evento, version_evento, payload
      FROM diario.eventos_entrada
      WHERE procesado_en IS NULL AND intentos < ${maxIntentos}::integer
      ORDER BY id_evento LIMIT ${limite}::integer FOR UPDATE SKIP LOCKED
    `;
    return filas.map(({ id_evento, evento, version_evento, payload }) => ({
      idEvento: id_evento.toString(),
      mensaje: {
        evento,
        version_evento,
        payload: {
          id_entrada: payload.id_entrada,
          id_usuario: payload.id_usuario,
          fecha_hora_registro: new Date(
            payload.fecha_hora_registro,
          ).toISOString(),
          fecha_local: payload.fecha_local,
        },
      },
    }));
  }

  async procesar(idUsuario: string, idsEvento: string[], maxIntentos: number) {
    if (idsEvento.length === 0) return { procesados: 0, fallo: false };
    const [resultado] = await this.prisma.$queryRaw<
      { procesados: number; fallo: boolean }[]
    >`
      SELECT * FROM diario.procesar_lote_metricas_actividad(
        ${idUsuario}::uuid, ARRAY[${Prisma.join(idsEvento)}]::bigint[], ${maxIntentos}::integer
      )
    `;
    return resultado;
  }
}
