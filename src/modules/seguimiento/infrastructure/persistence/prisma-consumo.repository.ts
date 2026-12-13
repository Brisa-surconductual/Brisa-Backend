import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  ConsumoRepository,
  type CalculoConsumo,
  type LecturaConsumo,
} from '../../application/ports/consumo.repository';
import type { ReporteConsumo } from '../../domain/consumo/frecuencia-consumo.calculador';
import {
  guardarConsumo,
  registrarEstadoConsumo,
  type FuenteConsumo,
} from './guardar-consumo';

interface TrabajoConsumo {
  id_usuario: string;
  fuente: FuenteConsumo;
  revision: bigint;
}

@Injectable()
export class PrismaConsumoRepository implements ConsumoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async procesarSiguiente(
    calcular: (
      id: string,
      reportes: ReporteConsumo[],
      ahora: Date,
    ) => Promise<CalculoConsumo>,
  ): Promise<boolean> {
    let trabajo: TrabajoConsumo | undefined;
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          [trabajo] = await tx.$queryRaw<TrabajoConsumo[]>`
          SELECT id_usuario, fuente::text, revision FROM seguimiento.recalculos_consumo
          WHERE disponible_desde <= now() ORDER BY disponible_desde, id_usuario LIMIT 1 FOR UPDATE SKIP LOCKED`;
          if (!trabajo) return false;
          const id = trabajo.id_usuario;
          const ahora = new Date();
          const reportes = await tx.$queryRaw<ReporteConsumo[]>`
          SELECT v.fecha_dia_local::text AS fecha,
            CASE WHEN v.fecha_corregida THEN v.fecha_creacion_origen ELSE v.timestamp_interaccion END AS capturado,
            v.valor_numerico::float8 AS valor, v.id_sesion, v.id_interaccion,
            v.id_unidad_temporal, v.estado_unidad::text, v.fuera_de_rango
          FROM seguimiento.variables_sesion v JOIN seguimiento.sesiones_chat s USING (id_sesion)
          WHERE v.id_usuario = ${id}::uuid AND v.codigo_variable = 'FRECUENCIA_VAPEO'
            AND s.tipo_sesion = 'REGULAR' AND s.estado_cierre = 'COMPLETADA'`;
          const resultado = await calcular(id, reportes, ahora);
          await guardarConsumo(tx, id, ahora, trabajo.fuente, resultado);
          if (resultado.proximoCierre === null) {
            await tx.$executeRaw`DELETE FROM seguimiento.recalculos_consumo WHERE id_usuario = ${id}::uuid`;
          } else {
            await tx.$executeRaw`
            UPDATE seguimiento.recalculos_consumo SET fuente = 'CIERRE_UNIDAD', disponible_desde = ${resultado.proximoCierre}, intentos = 0
            WHERE id_usuario = ${id}::uuid`;
          }
          return true;
        },
        { timeout: 15_000 },
      );
    } catch (cause) {
      if (!trabajo) throw cause;
      await this.aplazar(trabajo);
      return true;
    }
  }

  private async aplazar(trabajo: TrabajoConsumo): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const id = trabajo.id_usuario;
      const aplazado = await tx.$executeRaw`
        UPDATE seguimiento.recalculos_consumo
        SET disponible_desde = now() + make_interval(secs => LEAST(60, power(2, LEAST(intentos + 1, 6)))),
            intentos = LEAST(intentos + 1, 6)
        WHERE id_usuario = ${id}::uuid AND revision = ${trabajo.revision}`;
      if (aplazado === 0) return;
      const error =
        'No se pudo persistir el recálculo de consumo. Se programó un reintento.';
      await registrarEstadoConsumo(tx, id, new Date(), 'ERROR_CALCULO', error);
      await tx.$queryRaw`
        SELECT seguimiento.fn_registrar_bitacora('RECALCULO', ${id}::uuid,
          ${trabajo.fuente}::seguimiento.fuente_evento_enum, NULL,
          '[{"indicador":"FRECUENCIA_CONSUMO"},{"indicador":"TENDENCIA_CONSUMO"}]'::jsonb, 'FALLIDO', 0, ${error}, true)`;
    });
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
        WHERE b.id_usuario = ${id}::uuid AND b.estado = 'EXITOSO' AND i->>'indicador' = 'FRECUENCIA_CONSUMO' AND i ? 'excluidos'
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
