import { Injectable } from '@nestjs/common';
import { LineaBaseConsumoPort } from '../../../usuarios/application/ports/linea-base-consumo.port';
import {
  diaColombia,
  FrecuenciaConsumoCalculador,
  moverDia,
  VERSION_FRECUENCIA_CONSUMO,
  type ReporteConsumo,
} from '../../domain/consumo/frecuencia-consumo.calculador';
import {
  TendenciaConsumoCalculador,
  VERSION_TENDENCIA_CONSUMO,
} from '../../domain/consumo/tendencia-consumo.calculador';
import type {
  CalculadorIndicadores,
  Indicador,
  ResultadoCalculo,
  ResultadoIndicador,
} from '../ports/calculador-indicadores';
import {
  ConsumoRepository,
  type CalculoConsumo,
} from '../ports/consumo.repository';
import { ParametrosVigentesPort } from '../ports/parametros-vigentes.port';
import { UnidadesConsumoService } from '../services/unidades-consumo.service';

@Injectable()
export class CalcularConsumoUseCase implements CalculadorIndicadores {
  constructor(
    private readonly repositorio: ConsumoRepository,
    private readonly unidades: UnidadesConsumoService,
    private readonly lineaBase: LineaBaseConsumoPort,
    private readonly parametros: ParametrosVigentesPort,
  ) {}

  readonly indicadores = ['FRECUENCIA_CONSUMO', 'TENDENCIA_CONSUMO'] as const;

  async calcular(
    idUsuario: string,
    solicitados: Indicador[],
    ahora: Date,
  ): Promise<ResultadoCalculo> {
    const reportes = await this.repositorio.obtenerReportes(idUsuario);
    const calculo = await this.derivar(idUsuario, reportes, ahora);
    const unidades = await this.repositorio.guardar(idUsuario, ahora, calculo);
    const detalle: Partial<Record<Indicador, ResultadoIndicador>> = {
      FRECUENCIA_CONSUMO: {
        indicador: 'FRECUENCIA_CONSUMO',
        estado: 'ACTUALIZADO',
        version: VERSION_FRECUENCIA_CONSUMO,
        evidencia: {
          excluidos: calculo.excluidos.map(({ id_interaccion, valor }) => ({
            id_interaccion,
            valor,
          })),
          dias_con_reportes_contradictorios: calculo.contradictorios,
        },
      },
      TENDENCIA_CONSUMO: {
        indicador: 'TENDENCIA_CONSUMO',
        estado: 'ACTUALIZADO',
        version: VERSION_TENDENCIA_CONSUMO,
        evidencia: { unidades },
      },
    };
    return {
      indicadores: solicitados.flatMap((i) => detalle[i] ?? []),
      proximoCierre: calculo.proximoCierre,
    };
  }

  private async derivar(
    idUsuario: string,
    reportes: ReporteConsumo[],
    ahora: Date,
  ): Promise<CalculoConsumo> {
    const [unidades, base, parametros] = await Promise.all([
      this.unidades.listar(idUsuario, ahora),
      this.lineaBase.obtenerFrecuencia(idUsuario),
      this.parametros.obtenerSnapshot(),
    ]);
    const hoy = diaColombia(ahora);
    const maximo = parametros.RANGO_FRECUENCIA_DIARIA;
    const umbral = parametros.UMBRAL_TENDENCIA;
    const frecuencia = FrecuenciaConsumoCalculador(
      reportes,
      unidades,
      maximo,
      hoy,
    );
    const porUnidad = new Map(
      frecuencia.frecuencias.map((f) => [f.id_unidad_temporal, f.promedio]),
    );
    const tendencias = unidades
      .filter((u) => u.inicio <= hoy)
      .map((u, i) => {
        const anterior = i === 0 ? null : unidades[i - 1].id_unidad_temporal;
        const actual = porUnidad.get(u.id_unidad_temporal) ?? null;
        const referencia =
          anterior === null ? base : (porUnidad.get(anterior) ?? null);
        return {
          ...TendenciaConsumoCalculador(
            actual,
            referencia,
            anterior === null,
            umbral,
          ),
          id_unidad_temporal: u.id_unidad_temporal,
          id_unidad_referencia: anterior,
          promedio_actual: actual,
          promedio_referencia: referencia,
          tipo_valor:
            u.fin < hoy ? ('DEFINITIVO' as const) : ('PROVISIONAL' as const),
        };
      });
    const siguiente = unidades.find((u) => u.fin >= hoy);
    return {
      ...frecuencia,
      tendencias,
      maximo,
      umbral,
      proximoCierre:
        siguiente === undefined
          ? null
          : new Date(`${moverDia(siguiente.fin, 1)}T00:00:00-05:00`),
    };
  }
}
