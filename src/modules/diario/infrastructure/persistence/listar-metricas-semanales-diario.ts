import type { Prisma } from '@prisma/client';
import type { MetricaSemanalDiario } from '../../domain/results/metricas-semanales-diario';

export async function listarMetricasSemanalesDiario(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  idUsuario: string,
  periodo?: { inicio: string; fin: string },
): Promise<MetricaSemanalDiario[]> {
  const filas = await db.$queryRaw<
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
    WHERE (${periodo?.inicio ?? null}::date IS NULL OR m.fecha_fin_efectiva >= ${periodo?.inicio ?? null}::date)
      AND (${periodo?.fin ?? null}::date IS NULL OR m.fecha_inicio_efectiva <= ${periodo?.fin ?? null}::date)
    ORDER BY m.fecha_inicio_efectiva, m.id_unidad_temporal
  `;
  return filas.map((fila) => ({
    ...fila,
    marca_temporal_calculo: fila.marca_temporal_calculo.toISOString(),
  }));
}
