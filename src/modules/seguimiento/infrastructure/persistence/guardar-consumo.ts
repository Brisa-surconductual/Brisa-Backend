import type { Prisma } from '@prisma/client';
import type {
  CalculoConsumo,
  EstadoIndicadorConsumo,
} from '../../application/ports/consumo.repository';
import { VERSION_FRECUENCIA_CONSUMO } from '../../domain/consumo/frecuencia-consumo.calculador';
import { VERSION_TENDENCIA_CONSUMO } from '../../domain/consumo/tendencia-consumo.calculador';

export type FuenteConsumo = 'NUEVA_SESION_CHAT' | 'CIERRE_UNIDAD';

export async function registrarEstadoConsumo(
  tx: Prisma.TransactionClient,
  id: string,
  ahora: Date,
  estado: EstadoIndicadorConsumo,
  error: string | null = null,
): Promise<void> {
  const exito = estado === 'ACTUALIZADO' ? ahora : null;
  await tx.$executeRaw`
    INSERT INTO seguimiento.estado_indicadores (id_usuario, indicador, estado,
      fecha_ultimo_calculo_exitoso, fecha_ultimo_intento, ultimo_error, version_regla)
    SELECT ${id}::uuid, indicador::seguimiento.indicador_enum, ${estado}::seguimiento.estado_indicador_enum,
      ${exito}::timestamptz, ${ahora}::timestamptz, ${error}, version
    FROM (VALUES ('FRECUENCIA_CONSUMO', ${VERSION_FRECUENCIA_CONSUMO}),
      ('TENDENCIA_CONSUMO', ${VERSION_TENDENCIA_CONSUMO})) r(indicador, version)
    ON CONFLICT (id_usuario, indicador) DO UPDATE SET
      estado = EXCLUDED.estado, fecha_ultimo_intento = EXCLUDED.fecha_ultimo_intento,
      fecha_ultimo_calculo_exitoso = COALESCE(EXCLUDED.fecha_ultimo_calculo_exitoso, estado_indicadores.fecha_ultimo_calculo_exitoso),
      ultimo_error = EXCLUDED.ultimo_error, version_regla = EXCLUDED.version_regla`;
}

export async function guardarConsumo(
  tx: Prisma.TransactionClient,
  id: string,
  ahora: Date,
  fuente: FuenteConsumo,
  calculo: CalculoConsumo,
): Promise<void> {
  const parametros = JSON.stringify({
    RANGO_FRECUENCIA_DIARIA: calculo.maximo,
  });
  const dias = JSON.stringify(calculo.diarias);
  await tx.$executeRaw`
    DELETE FROM seguimiento.frecuencias_diarias f WHERE f.id_usuario = ${id}::uuid
      AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(${dias}::jsonb) x(fecha date) WHERE x.fecha = f.fecha_dia_local)`;
  await tx.$executeRaw`
    INSERT INTO seguimiento.frecuencias_diarias (id_usuario, fecha_dia_local, valor, tipo_reporte, id_sesion_origen,
      id_interaccion_origen, multiples_reportes, id_unidad_temporal, estado_unidad, version_regla, parametros_usados,
      referencia_datos_fuente, timestamp_calculo)
    SELECT ${id}::uuid, x.fecha, x.valor, x.tipo_reporte, x.id_sesion, x.id_interaccion, x.multiples_reportes,
      x.id_unidad_temporal, x.estado_unidad, ${VERSION_FRECUENCIA_CONSUMO}, ${parametros}::jsonb,
      jsonb_build_object('id_interaccion', x.id_interaccion), ${ahora}
    FROM jsonb_to_recordset(${dias}::jsonb) x(fecha date, valor integer, tipo_reporte seguimiento.tipo_reporte_frecuencia_enum,
      id_sesion uuid, id_interaccion uuid, multiples_reportes boolean, id_unidad_temporal uuid, estado_unidad seguimiento.estado_unidad_enum)
    ON CONFLICT (id_usuario, fecha_dia_local) DO UPDATE SET
      valor = EXCLUDED.valor, tipo_reporte = EXCLUDED.tipo_reporte, id_sesion_origen = EXCLUDED.id_sesion_origen,
      id_interaccion_origen = EXCLUDED.id_interaccion_origen, multiples_reportes = EXCLUDED.multiples_reportes,
      id_unidad_temporal = EXCLUDED.id_unidad_temporal, estado_unidad = EXCLUDED.estado_unidad, version_regla = EXCLUDED.version_regla,
      parametros_usados = EXCLUDED.parametros_usados, referencia_datos_fuente = EXCLUDED.referencia_datos_fuente,
      timestamp_calculo = EXCLUDED.timestamp_calculo`;

  await tx.$executeRaw`
    INSERT INTO seguimiento.frecuencias_unidad (id_usuario, id_unidad_temporal, promedio, dias_con_reporte, dias_sin_reporte,
      registros_excluidos_por_rango, estado_calculo, causa, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
    SELECT ${id}::uuid, x.id_unidad_temporal, x.promedio, x.dias_reportados, x.dias_sin_reporte, x.excluidos, x.estado,
      CASE WHEN x.promedio IS NULL THEN 'DATOS_INSUFICIENTES'::seguimiento.causa_no_calculada_enum END,
      ${VERSION_FRECUENCIA_CONSUMO}, ${parametros}::jsonb, jsonb_build_object('unidad', x.id_unidad_temporal), ${ahora}
    FROM jsonb_to_recordset(${JSON.stringify(calculo.frecuencias)}::jsonb) x(id_unidad_temporal uuid, promedio numeric,
      dias_reportados int, dias_sin_reporte int, excluidos int, estado seguimiento.estado_calculo_enum)
    ON CONFLICT (id_usuario, id_unidad_temporal) DO UPDATE SET
      promedio = EXCLUDED.promedio, dias_con_reporte = EXCLUDED.dias_con_reporte, dias_sin_reporte = EXCLUDED.dias_sin_reporte,
      registros_excluidos_por_rango = EXCLUDED.registros_excluidos_por_rango, estado_calculo = EXCLUDED.estado_calculo,
      causa = EXCLUDED.causa, version_regla = EXCLUDED.version_regla, parametros_usados = EXCLUDED.parametros_usados,
      referencia_datos_fuente = EXCLUDED.referencia_datos_fuente, timestamp_calculo = EXCLUDED.timestamp_calculo`;

  const [actualizadas] = await tx.$queryRaw<{ unidades: string[] }[]>`
    WITH cambios AS (
      INSERT INTO seguimiento.tendencias_consumo (id_usuario, id_unidad_temporal, tendencia, variacion_porcentual, causa,
        origen_referencia, promedio_actual, promedio_referencia, tipo_valor, version_regla,
        parametros_usados, referencia_datos_fuente, timestamp_calculo)
      SELECT ${id}::uuid, x.id_unidad_temporal, x.valor, x.variacion_porcentual, x.causa, x.origen_referencia,
        x.promedio_actual, x.promedio_referencia, x.tipo_valor, ${VERSION_TENDENCIA_CONSUMO},
        jsonb_build_object('UMBRAL_TENDENCIA', ${calculo.umbral}::numeric),
        jsonb_build_object('id_unidad_referencia', x.id_unidad_referencia), ${ahora}
      FROM jsonb_to_recordset(${JSON.stringify(calculo.tendencias)}::jsonb) x(id_unidad_temporal uuid, id_unidad_referencia uuid,
        valor seguimiento.tendencia_enum, variacion_porcentual numeric, causa seguimiento.causa_no_calculada_enum,
        origen_referencia seguimiento.origen_referencia_enum, promedio_actual numeric, promedio_referencia numeric,
        tipo_valor seguimiento.tipo_valor_enum)
      ON CONFLICT (id_usuario, id_unidad_temporal) DO UPDATE SET
        tendencia = EXCLUDED.tendencia, variacion_porcentual = EXCLUDED.variacion_porcentual, causa = EXCLUDED.causa,
        origen_referencia = EXCLUDED.origen_referencia, promedio_actual = EXCLUDED.promedio_actual,
        promedio_referencia = EXCLUDED.promedio_referencia, tipo_valor = EXCLUDED.tipo_valor, version_regla = EXCLUDED.version_regla,
        parametros_usados = EXCLUDED.parametros_usados, referencia_datos_fuente = EXCLUDED.referencia_datos_fuente,
        timestamp_calculo = EXCLUDED.timestamp_calculo
      WHERE tendencias_consumo.tipo_valor = 'PROVISIONAL'
      RETURNING id_unidad_temporal
    ) SELECT COALESCE(array_agg(id_unidad_temporal), '{}'::uuid[]) AS unidades FROM cambios`;

  const indicadores = [
    {
      indicador: 'FRECUENCIA_CONSUMO',
      version: VERSION_FRECUENCIA_CONSUMO,
      excluidos: calculo.excluidos.map(({ id_interaccion, valor }) => ({
        id_interaccion,
        valor,
      })),
      dias_con_reportes_contradictorios: calculo.contradictorios,
    },
    {
      indicador: 'TENDENCIA_CONSUMO',
      version: VERSION_TENDENCIA_CONSUMO,
      unidades: actualizadas.unidades,
    },
  ];
  await tx.$queryRaw`
    SELECT seguimiento.fn_registrar_bitacora('RECALCULO', ${id}::uuid, ${fuente}::seguimiento.fuente_evento_enum,
      NULL, ${JSON.stringify(indicadores)}::jsonb, 'EXITOSO', 0)`;
  await registrarEstadoConsumo(tx, id, ahora, 'ACTUALIZADO');
}
