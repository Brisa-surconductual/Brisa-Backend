import type {
  FrecuenciaConsumoCalculador,
  FrecuenciaUnidad,
  ReporteConsumo,
} from '../../domain/consumo/frecuencia-consumo.calculador';
import type { TendenciaConsumo } from '../../domain/consumo/tendencia-consumo.calculador';

export type TipoValorConsumo = 'PROVISIONAL' | 'DEFINITIVO';
export type EstadoIndicadorConsumo =
  'ACTUALIZADO' | 'CALCULANDO' | 'ERROR_CALCULO' | 'DESACTUALIZADO';

export interface TendenciaPersistible extends TendenciaConsumo {
  id_unidad_temporal: string;
  id_unidad_referencia: string | null;
  promedio_actual: number | null;
  promedio_referencia: number | null;
  tipo_valor: TipoValorConsumo;
}

export interface CalculoConsumo extends ReturnType<
  typeof FrecuenciaConsumoCalculador
> {
  tendencias: TendenciaPersistible[];
  maximo: number;
  umbral: number;
  proximoCierre: Date | null;
}

export interface LecturaConsumo {
  diarias: Array<{
    fecha: string;
    valor: number;
    tipo_reporte: 'EXPLICITO_POSITIVO' | 'EXPLICITO_CERO';
    id_sesion: string;
  }>;
  frecuencias: FrecuenciaUnidad[];
  tendencia: (TendenciaConsumo & { tipo_valor: TipoValorConsumo }) | null;
  total_dias_reportados: number;
  excluidos: number;
  estado_indicador: EstadoIndicadorConsumo;
  fecha_ultimo_calculo: Date | null;
}

export abstract class ConsumoRepository {
  abstract obtenerReportes(idUsuario: string): Promise<ReporteConsumo[]>;

  /** Persiste frecuencia y tendencia; devuelve las tendencias que cambiaron. */
  abstract guardar(
    idUsuario: string,
    ahora: Date,
    calculo: CalculoConsumo,
  ): Promise<string[]>;

  abstract leer(
    idUsuario: string,
    idUnidad: string | null,
    desde: string,
    hasta: string,
  ): Promise<LecturaConsumo>;
}
