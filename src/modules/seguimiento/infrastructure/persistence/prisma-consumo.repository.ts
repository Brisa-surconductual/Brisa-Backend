import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  ConsumoRepository,
  type CalculoConsumo,
  type LecturaConsumo,
} from '../../application/ports/consumo.repository';
import type { ReporteConsumo } from '../../domain/consumo/frecuencia-consumo.calculador';
import { configuracionRecalculo } from '../../application/services/configuracion-recalculo';
import { guardarConsumo } from './guardar-consumo';

@Injectable()
export class PrismaConsumoRepository implements ConsumoRepository {
  constructor(private readonly prisma: PrismaService) {}

  obtenerReportes(id: string): Promise<ReporteConsumo[]> {
    return this.prisma.$queryRaw<ReporteConsumo[]>`
      SELECT v.fecha_dia_local::text AS fecha,
        CASE WHEN v.fecha_corregida THEN v.fecha_creacion_origen ELSE v.timestamp_interaccion END AS capturado,
        v.valor_numerico::float8 AS valor, v.id_sesion, v.id_interaccion,
        v.id_unidad_temporal, v.estado_unidad::text, v.fuera_de_rango,
        -- Misma frontera que la trazabilidad del chat y siempre con la hora de
        -- captura, también si la respuesta se sincronizó días después.
        COALESCE(v.timestamp_interaccion >= cronograma.fn_apertura_dia_unidad_usuario(
          v.id_usuario, s.id_unidad_flujo, (u.fecha_fin - u.fecha_inicio + 2)::int), false) AS unidad_terminada
      FROM seguimiento.variables_sesion v JOIN seguimiento.sesiones_chat s USING (id_sesion)
      LEFT JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal = s.id_unidad_flujo
      WHERE v.id_usuario = ${id}::uuid AND v.codigo_variable = 'FRECUENCIA_VAPEO'
        AND s.tipo_sesion = 'REGULAR'`;
  }

  guardar(id: string, ahora: Date, calculo: CalculoConsumo): Promise<string[]> {
    return this.prisma.$transaction(
      (tx) => guardarConsumo(tx, id, ahora, calculo),
      { timeout: configuracionRecalculo().timeoutMs },
    );
  }

  leer(
    id: string,
    unidad: string | null,
    desde: string,
    hasta: string,
  ): Promise<LecturaConsumo> {
    return this.prisma.$transaction(
      async (tx) => {
        const diarias = await tx.$queryRaw<LecturaConsumo['diarias']>`
        SELECT fecha_dia_local::text AS fecha, valor, tipo_reporte::text, id_sesion_origen AS id_sesion
        FROM seguimiento.frecuencias_diarias WHERE id_usuario = ${id}::uuid
          AND fecha_dia_local BETWEEN ${desde}::date AND ${hasta}::date ORDER BY fecha_dia_local`;
        const frecuencias = await tx.$queryRaw<LecturaConsumo['frecuencias']>`
        SELECT id_unidad_temporal, promedio::float8, dias_con_reporte AS dias_reportados, dias_sin_reporte,
          registros_excluidos_por_rango AS excluidos, estado_calculo::text AS estado
        FROM seguimiento.frecuencias_unidad WHERE id_usuario = ${id}::uuid`;
        const [tendencia] = await tx.$queryRaw<
          NonNullable<LecturaConsumo['tendencia']>[]
        >`
        SELECT tendencia::text AS valor, variacion_porcentual::float8, origen_referencia::text, causa::text, tipo_valor::text
        FROM seguimiento.tendencias_consumo WHERE id_usuario = ${id}::uuid AND id_unidad_temporal = ${unidad}::uuid`;
        const [total] = await tx.$queryRaw<{ dias: number }[]>`
        SELECT count(*)::int AS dias FROM seguimiento.frecuencias_diarias WHERE id_usuario = ${id}::uuid`;
        const [estado] = await tx.$queryRaw<
          Pick<LecturaConsumo, 'estado_indicador' | 'fecha_ultimo_calculo'>[]
        >`
        SELECT estado::text AS estado_indicador, fecha_ultimo_calculo_exitoso AS fecha_ultimo_calculo
        FROM seguimiento.estado_indicadores WHERE id_usuario = ${id}::uuid AND indicador = 'FRECUENCIA_CONSUMO'`;
        const [alerta] = await tx.$queryRaw<{ excluidos: number }[]>`
        SELECT jsonb_array_length(i->'excluidos') AS excluidos
        FROM seguimiento.bitacora_recalculo b CROSS JOIN LATERAL jsonb_array_elements(b.indicadores_procesados) i
        WHERE b.id_usuario = ${id}::uuid AND b.estado IN ('EXITOSO', 'PARCIAL') AND i->>'indicador' = 'FRECUENCIA_CONSUMO' AND i ? 'excluidos'
        ORDER BY b.fecha_registro DESC, b.id_bitacora DESC LIMIT 1`;
        return {
          diarias,
          frecuencias,
          tendencia: tendencia ?? null,
          total_dias_reportados: total.dias,
          excluidos: alerta?.excluidos ?? 0,
          estado_indicador: estado?.estado_indicador ?? 'DESACTUALIZADO',
          fecha_ultimo_calculo: estado?.fecha_ultimo_calculo ?? null,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
