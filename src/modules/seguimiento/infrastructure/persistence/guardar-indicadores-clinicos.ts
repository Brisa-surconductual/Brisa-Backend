import type { Prisma } from '@prisma/client';
import type { CalculoIndicadoresClinicos } from '../../application/ports/indicadores-clinicos.repository';
import { VERSION_REGLA_CLINICA as versiones } from '../../domain/craving-emocion/indicadores-clinicos';

export async function guardarIndicadoresClinicos(
  tx: Prisma.TransactionClient,
  id: string,
  ahora: Date,
  calculo: CalculoIndicadoresClinicos,
): Promise<void> {
  const { patrones: p, asociacion: a, minimo } = calculo;
  await tx.$executeRaw`
    INSERT INTO seguimiento.patrones_craving (
      id_usuario, patron_hora_pico, promedio_craving_hora_pico, patron_dia_pico, promedio_craving_dia_pico,
      total_entradas_validas, total_entradas_excluidas, estado_calculo, causa, version_regla, parametros_usados,
      referencia_datos_fuente, timestamp_calculo
    ) VALUES (${id}::uuid, ${p.patron_hora_pico}::seguimiento.franja_horaria_enum[], ${p.promedio_craving_hora_pico},
      ${p.patron_dia_pico}::seguimiento.dia_semana_enum[], ${p.promedio_craving_dia_pico}, ${p.total_entradas_validas},
      ${p.total_entradas_excluidas}, ${p.estado_calculo}::seguimiento.estado_calculo_enum, ${p.causa}::seguimiento.causa_no_calculada_enum,
      ${versiones.PATRONES_CRAVING}, jsonb_build_object('MINIMO_ENTRADAS_ANALISIS', ${minimo}::int),
      '{"fuentes":["DIARIO","CHAT"]}'::jsonb, ${ahora})
    ON CONFLICT (id_usuario) DO UPDATE SET
      patron_hora_pico = EXCLUDED.patron_hora_pico, promedio_craving_hora_pico = EXCLUDED.promedio_craving_hora_pico,
      patron_dia_pico = EXCLUDED.patron_dia_pico, promedio_craving_dia_pico = EXCLUDED.promedio_craving_dia_pico,
      total_entradas_validas = EXCLUDED.total_entradas_validas, total_entradas_excluidas = EXCLUDED.total_entradas_excluidas,
      estado_calculo = EXCLUDED.estado_calculo, causa = EXCLUDED.causa, version_regla = EXCLUDED.version_regla,
      parametros_usados = EXCLUDED.parametros_usados, referencia_datos_fuente = EXCLUDED.referencia_datos_fuente,
      timestamp_calculo = EXCLUDED.timestamp_calculo`;

  await tx.$executeRaw`
    INSERT INTO seguimiento.distribuciones_emocionales (
      id_usuario, periodo_agrupacion, periodo_referencia, distribucion, estado_predominante, causa_predominante,
      total_entradas, total_entradas_excluidas, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo
    )
    SELECT ${id}::uuid, ${calculo.agrupacion}::seguimiento.periodo_agrupacion_enum, x.periodo_referencia, x.distribucion,
      x.estado_predominante, x.causa_predominante, x.total_entradas, x.total_entradas_excluidas, ${versiones.DISTRIBUCION_EMOCIONAL},
      '{}'::jsonb, jsonb_build_object('fuente', 'DIARIO', 'conteos_por_version_catalogo', x.conteos_por_version_catalogo), ${ahora}
    FROM jsonb_to_recordset(${JSON.stringify(calculo.distribuciones)}::jsonb)
      x(periodo_referencia text, distribucion jsonb, estado_predominante text[], causa_predominante seguimiento.causa_no_calculada_enum,
        total_entradas int, total_entradas_excluidas int, conteos_por_version_catalogo jsonb)
    ON CONFLICT (id_usuario, periodo_agrupacion, periodo_referencia) DO UPDATE SET
      distribucion = EXCLUDED.distribucion, estado_predominante = EXCLUDED.estado_predominante, causa_predominante = EXCLUDED.causa_predominante,
      total_entradas = EXCLUDED.total_entradas, total_entradas_excluidas = EXCLUDED.total_entradas_excluidas, version_regla = EXCLUDED.version_regla,
      parametros_usados = EXCLUDED.parametros_usados, referencia_datos_fuente = EXCLUDED.referencia_datos_fuente,
      timestamp_calculo = EXCLUDED.timestamp_calculo`;

  await tx.$executeRaw`
    INSERT INTO seguimiento.craving_unidad (
      id_usuario, id_unidad_temporal, promedio, causa_promedio, tendencia, variacion_porcentual, causa_tendencia, n_diario, n_chat,
      total_registros, total_entradas_excluidas, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo
    )
    SELECT ${id}::uuid, x.id_unidad_temporal, x.promedio, x.causa_promedio, x.tendencia, x.variacion_porcentual, x.causa_tendencia,
      x.n_diario, x.n_chat, x.total_registros, x.total_entradas_excluidas, ${versiones.CRAVING_UNIDAD},
      jsonb_build_object('UMBRAL_TENDENCIA', ${calculo.umbral}::numeric),
      jsonb_build_object('fuentes', ARRAY['DIARIO','CHAT'], 'id_unidad_referencia', x.id_unidad_referencia), ${ahora}
    FROM jsonb_to_recordset(${JSON.stringify(calculo.cravingPorUnidad)}::jsonb)
      x(id_unidad_temporal uuid, id_unidad_referencia uuid, promedio numeric, causa_promedio seguimiento.causa_no_calculada_enum,
        tendencia seguimiento.tendencia_enum, variacion_porcentual numeric, causa_tendencia seguimiento.causa_no_calculada_enum,
        n_diario int, n_chat int, total_registros int, total_entradas_excluidas int)
    ON CONFLICT (id_usuario, id_unidad_temporal) DO UPDATE SET
      promedio = EXCLUDED.promedio, causa_promedio = EXCLUDED.causa_promedio, tendencia = EXCLUDED.tendencia,
      variacion_porcentual = EXCLUDED.variacion_porcentual, causa_tendencia = EXCLUDED.causa_tendencia,
      n_diario = EXCLUDED.n_diario, n_chat = EXCLUDED.n_chat, total_registros = EXCLUDED.total_registros,
      total_entradas_excluidas = EXCLUDED.total_entradas_excluidas, version_regla = EXCLUDED.version_regla,
      parametros_usados = EXCLUDED.parametros_usados, referencia_datos_fuente = EXCLUDED.referencia_datos_fuente,
      timestamp_calculo = EXCLUDED.timestamp_calculo`;

  await tx.$executeRaw`
    INSERT INTO seguimiento.asociaciones_emocion_craving (
      id_usuario, promedio_por_categoria, categoria_mayor, promedio_maximo, minimo_utilizado, observacion,
      total_entradas_analizadas, total_entradas_excluidas, estado_calculo, causa,
      version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo
    ) VALUES (${id}::uuid, ${JSON.stringify(a.promedio_por_categoria)}::jsonb, ${a.categoria_mayor}::text[],
      ${a.promedio_maximo}, ${a.minimo_utilizado}, ${a.observacion}, ${a.total_entradas_analizadas},
      ${a.total_entradas_excluidas}, ${a.estado_calculo}::seguimiento.estado_calculo_enum, ${a.causa}::seguimiento.causa_no_calculada_enum,
      ${versiones.ASOCIACION_EMOCION_CRAVING}, jsonb_build_object('MINIMO_ENTRADAS_ANALISIS', ${minimo}::int),
      '{"fuente":"DIARIO"}'::jsonb, ${ahora})
    ON CONFLICT (id_usuario) DO UPDATE SET
      promedio_por_categoria = EXCLUDED.promedio_por_categoria, categoria_mayor = EXCLUDED.categoria_mayor,
      promedio_maximo = EXCLUDED.promedio_maximo, minimo_utilizado = EXCLUDED.minimo_utilizado, observacion = EXCLUDED.observacion,
      total_entradas_analizadas = EXCLUDED.total_entradas_analizadas, total_entradas_excluidas = EXCLUDED.total_entradas_excluidas,
      estado_calculo = EXCLUDED.estado_calculo, causa = EXCLUDED.causa, version_regla = EXCLUDED.version_regla,
      parametros_usados = EXCLUDED.parametros_usados, referencia_datos_fuente = EXCLUDED.referencia_datos_fuente,
      timestamp_calculo = EXCLUDED.timestamp_calculo`;
}

const indicadores = Object.entries(versiones).map(([indicador, version]) => ({
  indicador,
  version,
}));

export async function registrarCalculoClinico(
  tx: Prisma.TransactionClient,
  id: string,
  fuente: string,
  ahora: Date,
  duracion: number,
  error: string | null = null,
): Promise<void> {
  const datos = JSON.stringify(indicadores);
  const estado = error ? 'ERROR_CALCULO' : 'ACTUALIZADO';
  const estadoBitacora = error ? 'FALLIDO' : 'EXITOSO';
  await tx.$executeRaw`
    INSERT INTO seguimiento.estado_indicadores (
      id_usuario, indicador, estado, fecha_ultimo_calculo_exitoso, fecha_ultimo_intento, ultimo_error, version_regla
    )
    SELECT ${id}::uuid, r.indicador, ${estado}::seguimiento.estado_indicador_enum,
      ${error ? null : ahora}::timestamptz, ${ahora}::timestamptz, ${error}, r.version
    FROM jsonb_to_recordset(${datos}::jsonb) r(indicador seguimiento.indicador_enum, version text)
    ON CONFLICT (id_usuario, indicador) DO UPDATE SET
      estado = EXCLUDED.estado, fecha_ultimo_intento = EXCLUDED.fecha_ultimo_intento,
      fecha_ultimo_calculo_exitoso = COALESCE(EXCLUDED.fecha_ultimo_calculo_exitoso, estado_indicadores.fecha_ultimo_calculo_exitoso),
      ultimo_error = EXCLUDED.ultimo_error, version_regla = EXCLUDED.version_regla`;
  await tx.$queryRaw`
    SELECT seguimiento.fn_registrar_bitacora('RECALCULO', ${id}::uuid, ${fuente}::seguimiento.fuente_evento_enum,
      NULL, ${datos}::jsonb, ${estadoBitacora}::seguimiento.estado_recalculo_enum, ${duracion}::int, ${error}, ${error !== null})`;
}
