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
  type AgrupacionEmocional,
  type UnidadClinica,
} from '../../domain/craving-emocion/indicadores-clinicos';
import { PatronesCravingCalculador } from '../../domain/craving-emocion/patrones-craving.calculador';
import { agruparPeriodosCalendario } from '../../domain/craving-emocion/periodos-emocionales';
import { nivelValido } from '../../domain/craving-emocion/promedios';
import {
  IndicadoresClinicosRepository,
  type CalculoIndicadoresClinicos,
  type DatosClinicos,
} from '../ports/indicadores-clinicos.repository';
import { ParametrosVigentesPort } from '../ports/parametros-vigentes.port';

@Injectable()
export class CalcularIndicadoresClinicosUseCase {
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
      new Logger(CalcularIndicadoresClinicosUseCase.name).warn(
        'Periodo de distribución emocional inválido. Se usa POR_UNIDAD_CRONOGRAMA.',
      );
    }
    this.agrupacion = valida ?? 'POR_UNIDAD_CRONOGRAMA';
  }

  procesarSiguiente(): Promise<boolean> {
    return this.repositorio.procesarSiguiente((id, datos, ahora) =>
      this.calcular(id, datos, ahora),
    );
  }

  private async calcular(
    id: string,
    datos: DatosClinicos,
    ahora: Date,
  ): Promise<CalculoIndicadoresClinicos> {
    const [{ unidades }, parametros] = await Promise.all([
      this.cronograma.unidadesEfectivasUsuario(id, ahora),
      this.parametros.obtenerSnapshot(),
    ]);
    const hoy = diaColombia(ahora);
    const diario = datos.diario.filter((r) => r.fecha <= hoy);
    const craving = datos.craving.filter((r) => r.fecha <= hoy);
    const unidadesIniciadas = unidades
      .filter((u) => u.fecha_inicio_efectiva <= hoy)
      .sort((a, b) =>
        a.fecha_inicio_efectiva.localeCompare(b.fecha_inicio_efectiva),
      );
    const diarioPorUnidad = asignarPorUnidad(diario, unidadesIniciadas);
    const cravingPorUnidad = asignarPorUnidad(craving, unidadesIniciadas);
    const sinNivel = diario.filter(
      ({ deseo_no_seguro, nivel }) => deseo_no_seguro || !nivelValido(nivel),
    );
    const sinNivelPorUnidad = asignarPorUnidad(sinNivel, unidadesIniciadas);
    const porPeriodo =
      this.agrupacion === 'POR_UNIDAD_CRONOGRAMA'
        ? diarioPorUnidad
        : agruparPeriodosCalendario(diario, hoy, this.agrupacion);
    const minimo = parametros.MINIMO_ENTRADAS_ANALISIS;
    const umbral = parametros.UMBRAL_TENDENCIA;
    const promedios = unidadesIniciadas.map(
      ({ id_unidad_temporal: unidad }) => ({
        id_unidad_temporal: unidad,
        ...PromedioCravingUnidadCalculador(
          cravingPorUnidad.get(unidad) ?? [],
          sinNivelPorUnidad.get(unidad)?.length ?? 0,
        ),
      }),
    );
    return {
      agrupacion: this.agrupacion,
      minimo,
      umbral,
      patrones: PatronesCravingCalculador(craving, sinNivel.length, minimo),
      distribuciones: Array.from(
        porPeriodo,
        ([periodo_referencia, entradas]) => ({
          periodo_referencia,
          ...DistribucionEmocionalCalculador(entradas),
        }),
      ),
      cravingPorUnidad: promedios.map((actual, i) => ({
        ...actual,
        id_unidad_referencia: promedios[i - 1]?.id_unidad_temporal ?? null,
        ...TendenciaCravingUnidadCalculador(
          actual.promedio,
          promedios[i - 1]?.promedio ?? null,
          umbral,
        ),
      })),
      asociacion: AsociacionEmocionCravingCalculador(diario, minimo),
    };
  }
}

function asignarPorUnidad<T extends { fecha: string; en_pausa: boolean }>(
  registros: readonly T[],
  unidades: readonly UnidadClinica[],
): Map<string, T[]> {
  const resultado = new Map(
    unidades.map((u) => [u.id_unidad_temporal, [] as T[]]),
  );
  const ordenados = [...registros].sort((a, b) =>
    a.fecha.localeCompare(b.fecha),
  );
  let indice = 0;
  for (const registro of ordenados) {
    if (registro.en_pausa) continue;
    while (unidades[indice]?.fecha_fin_efectiva < registro.fecha) indice++;
    const unidad = unidades[indice];
    if (unidad && unidad.fecha_inicio_efectiva <= registro.fecha) {
      resultado.get(unidad.id_unidad_temporal)?.push(registro);
    }
  }
  return resultado;
}
