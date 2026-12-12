import { Injectable } from '@nestjs/common';
import { LineaBaseConsumoPort } from '../../../usuarios/application/ports/linea-base-consumo.port';
import {
  diaColombia,
  FrecuenciaConsumoCalculador,
  moverDia,
  type ReporteConsumo,
} from '../../domain/consumo/frecuencia-consumo.calculador';
import { TendenciaConsumoCalculador } from '../../domain/consumo/tendencia-consumo.calculador';
import {
  ConsumoRepository,
  type CalculoConsumo,
} from '../ports/consumo.repository';
import { ParametrosVigentesPort } from '../ports/parametros-vigentes.port';
import { UnidadesConsumoService } from '../services/unidades-consumo.service';

@Injectable()
export class CalcularConsumoUseCase {
  constructor(
    private readonly repositorio: ConsumoRepository,
    private readonly unidades: UnidadesConsumoService,
    private readonly lineaBase: LineaBaseConsumoPort,
    private readonly parametros: ParametrosVigentesPort,
  ) {}

  procesarSiguiente(): Promise<boolean> {
    return this.repositorio.procesarSiguiente((id, reportes, ahora) =>
      this.calcular(id, reportes, ahora),
    );
  }

  private async calcular(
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
