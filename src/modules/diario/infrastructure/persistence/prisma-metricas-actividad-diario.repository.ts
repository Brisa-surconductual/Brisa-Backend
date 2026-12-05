import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  MetricasActividadDiarioRepository,
  type EventoEntradaRegistrada,
  type EventoOutboxDiario,
  type UnidadParaMetricas,
} from '../../domain/repositories/metricas-actividad-diario.repository';
import type { MetricasActividadDiario } from '../../domain/results/metricas-actividad-diario';

import type { MetricaSemanalDiario } from '../../domain/results/metricas-semanales-diario';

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

  async listarSemanales(idUsuario: string): Promise<MetricaSemanalDiario[]> {
    const filas = await this.prisma.$queryRaw<
      (Omit<MetricaSemanalDiario, 'marca_temporal_calculo'> & {
        marca_temporal_calculo: Date;
      })[]
    >`
      SELECT m.id_unidad_temporal,
        to_char(m.fecha_inicio_efectiva, 'YYYY-MM-DD') AS fecha_inicio_efectiva,
        to_char(m.fecha_fin_efectiva, 'YYYY-MM-DD') AS fecha_fin_efectiva,
        m.dias_unidad, m.frecuencia_uso_semanal,
        m.porcentaje_cumplimiento_minimo::float8 AS porcentaje_cumplimiento_minimo,
        m.porcentaje_cumplimiento_optimo::float8 AS porcentaje_cumplimiento_optimo,
        m.marca_temporal_calculo
      FROM diario.listar_metricas_semanales(${idUsuario}::uuid) m
    `;
    return filas.map((fila) => ({
      ...fila,
      marca_temporal_calculo: fila.marca_temporal_calculo.toISOString(),
    }));
  }

  async registrarFalloCronograma(
    idUsuario: string,
    idsEvento: string[],
    maxIntentos: number,
  ): Promise<number> {
    if (idsEvento.length === 0) return 0;
    return this.prisma.$executeRaw`
      UPDATE diario.eventos_entrada SET intentos = intentos + 1, ultimo_error = 'RF50_CRONOGRAMA_NO_DISPONIBLE'
      WHERE id_usuario = ${idUsuario}::uuid AND procesado_en IS NULL AND intentos < ${maxIntentos}::integer
        AND id_evento IN (${Prisma.join(idsEvento.map((id) => BigInt(id)))})
    `;
  }

  async procesar(
    idUsuario: string,
    idsEvento: string[],
    maxIntentos: number,
    unidades: UnidadParaMetricas[] | null,
  ) {
    if (idsEvento.length === 0)
      return { procesados: 0, fallo: false, codigo_error: null };
    const unidadesSql = unidades === null ? null : JSON.stringify(unidades);
    const [resultado] = await this.prisma.$queryRaw<
      { procesados: number; fallo: boolean; codigo_error: string | null }[]
    >`
      SELECT * FROM diario.procesar_lote_metricas_actividad(
        ${idUsuario}::uuid, ARRAY[${Prisma.join(idsEvento)}]::bigint[], ${maxIntentos}::integer,
        ${unidadesSql}::jsonb
      )
    `;
    return resultado;
  }
}
