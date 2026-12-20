import { Injectable, Logger } from '@nestjs/common';
import { CronogramaUbicacionPort } from '../../../cronograma/application/ports/cronograma-ubicacion.port';
import { diaColombia } from '../../domain/consumo/frecuencia-consumo.calculador';
import { AsociacionEmocionCravingCalculador } from '../../domain/craving-emocion/asociacion-emocion-craving.calculador';
import {
  PromedioCravingUnidadCalculador,
  TendenciaCravingUnidadCalculador,
} from '../../domain/craving-emocion/craving-unidad.calculador';
import { DistribucionEmocionalCalculador } from '../../domain/craving-emocion/distribucion-emocional.calculador';
import {
  AGRUPACIONES_EMOCIONALES,
  VERSION_REGLA_CLINICA,
  type AgrupacionEmocional,
  type UnidadClinica,
} from '../../domain/craving-emocion/indicadores-clinicos';
import { PatronesCravingCalculador } from '../../domain/craving-emocion/patrones-craving.calculador';
import {
  unidadIniciada,
  unidadVigente,
  type LimitesUnidad,
} from '../../domain/policies/unidad-terminada.policy';
import { agruparPeriodosCalendario } from '../../domain/craving-emocion/periodos-emocionales';
import { nivelValido } from '../../domain/craving-emocion/promedios';
import type {
  CalculadorIndicadores,
  Indicador,
  ResultadoCalculo,
  ResultadoIndicador,
} from '../ports/calculador-indicadores';
import {
  IndicadoresClinicosRepository,
  type CalculoIndicadoresClinicos,
  type DatosClinicos,
} from '../ports/indicadores-clinicos.repository';
import { ParametrosVigentesPort } from '../ports/parametros-vigentes.port';

@Injectable()
export class CalcularIndicadoresClinicosUseCase implements CalculadorIndicadores {
  private readonly logger = new Logger(CalcularIndicadoresClinicosUseCase.name);
  private readonly agrupacion: AgrupacionEmocional;

  constructor(
    private readonly repositorio: IndicadoresClinicosRepository,
    private readonly cronograma: CronogramaUbicacionPort,
    private readonly parametros: ParametrosVigentesPort,
  ) {
    const configurada = process.env.SEGUIMIENTO_PERIODO_AGRUPACION_EMOCIONAL;
    const valida = AGRUPACIONES_EMOCIONALES.find(
      (valor) => valor === configurada,
    );
    if (configurada && !valida) {
      this.logger.warn(
        'Periodo de distribución emocional inválido. Se usa POR_UNIDAD_CRONOGRAMA.',
      );
    }
    this.agrupacion = valida ?? 'POR_UNIDAD_CRONOGRAMA';
  }

  readonly indicadores = [
    'PATRONES_CRAVING',
    'DISTRIBUCION_EMOCIONAL',
    'CRAVING_UNIDAD',
    'ASOCIACION_EMOCION_CRAVING',
  ] as const;

  async calcular(
    id: string,
    solicitados: Indicador[],
    ahora: Date,
  ): Promise<ResultadoCalculo> {
    const [datos, { unidades }, parametros] = await Promise.all([
      this.repositorio.leerDatos(id),
      this.cronograma.unidadesEfectivasUsuario(id, ahora),
      this.parametros.obtenerSnapshot(),
    ]);
    const hoy = diaColombia(ahora);
    const diario = datos.diario.filter((r) => r.fecha <= hoy);
    const craving = datos.craving.filter((r) => r.fecha <= hoy);
    const unidadesIniciadas = unidades
      .filter((u) => unidadIniciada(u, ahora))
      .sort((a, b) =>
        a.fecha_inicio_efectiva.localeCompare(b.fecha_inicio_efectiva),
      );
    const sinNivel = diario.filter(
      ({ deseo_no_seguro, nivel }) => deseo_no_seguro || !nivelValido(nivel),
    );
    const minimo = parametros.MINIMO_ENTRADAS_ANALISIS;
    const umbral = parametros.UMBRAL_TENDENCIA;

    const calculos: Record<
      (typeof this.indicadores)[number],
      () => Promise<void>
    > = {
      PATRONES_CRAVING: () =>
        this.repositorio.guardarPatrones(
          id,
          ahora,
          PatronesCravingCalculador(craving, sinNivel.length, minimo),
          minimo,
        ),
      DISTRIBUCION_EMOCIONAL: () => {
        const porPeriodo =
          this.agrupacion === 'POR_UNIDAD_CRONOGRAMA'
            ? asignarPorUnidad(diario, unidadesIniciadas)
            : agruparPeriodosCalendario(diario, hoy, this.agrupacion);
        return this.repositorio.guardarDistribuciones(
          id,
          ahora,
          this.agrupacion,
          Array.from(porPeriodo, ([periodo_referencia, entradas]) => ({
            periodo_referencia,
            ...DistribucionEmocionalCalculador(entradas),
          })),
        );
      },
      CRAVING_UNIDAD: () =>
        this.repositorio.guardarCravingPorUnidad(
          id,
          ahora,
          cravingPorUnidad(craving, sinNivel, unidadesIniciadas, umbral),
          umbral,
        ),
      ASOCIACION_EMOCION_CRAVING: () =>
        this.repositorio.guardarAsociacion(
          id,
          ahora,
          AsociacionEmocionCravingCalculador(diario, minimo),
          minimo,
        ),
    };

    const resultados: ResultadoIndicador[] = [];
    for (const indicador of this.indicadores) {
      if (!solicitados.includes(indicador)) continue;
      const version = VERSION_REGLA_CLINICA[indicador];
      try {
        await calculos[indicador]();
        resultados.push({ indicador, estado: 'ACTUALIZADO', version });
      } catch (cause) {
        this.logger.warn(
          `No se pudo calcular ${indicador} (${cause instanceof Error ? cause.name : 'error'}).`,
        );
        resultados.push({
          indicador,
          estado: 'ERROR_CALCULO',
          version,
          error: 'FALLO_CALCULO',
        });
      }
    }
    return { indicadores: resultados };
  }
}

function cravingPorUnidad(
  craving: DatosClinicos['craving'],
  sinNivel: DatosClinicos['diario'],
  unidades: readonly (UnidadClinica & LimitesUnidad)[],
  umbral: number,
): CalculoIndicadoresClinicos['cravingPorUnidad'] {
  const registros = asignarPorUnidad(craving, unidades);
  const excluidos = asignarPorUnidad(sinNivel, unidades);
  const promedios = unidades.map(({ id_unidad_temporal: unidad }) => ({
    id_unidad_temporal: unidad,
    ...PromedioCravingUnidadCalculador(
      registros.get(unidad) ?? [],
      excluidos.get(unidad)?.length ?? 0,
    ),
  }));
  return promedios.map((actual, i) => ({
    ...actual,
    id_unidad_referencia: promedios[i - 1]?.id_unidad_temporal ?? null,
    ...TendenciaCravingUnidadCalculador(
      actual.promedio,
      promedios[i - 1]?.promedio ?? null,
      umbral,
    ),
  }));
}

/** Cada registro es de la unidad que corría a su hora, no la de su fecha. */
function asignarPorUnidad<T extends { instante: Date; en_pausa: boolean }>(
  registros: readonly T[],
  unidades: readonly (UnidadClinica & LimitesUnidad)[],
): Map<string, T[]> {
  const resultado = new Map(
    unidades.map((u) => [u.id_unidad_temporal, [] as T[]]),
  );
  for (const registro of registros) {
    if (registro.en_pausa) continue;
    const unidad = unidades.find((u) => unidadVigente(u, registro.instante));
    if (unidad) resultado.get(unidad.id_unidad_temporal)?.push(registro);
  }
  return resultado;
}
