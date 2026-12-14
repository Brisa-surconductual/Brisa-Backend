import type {
  MetricaDiarioAdherencia,
  ValorComponente,
} from '../../domain/adherencia/adherencia.calculadores';

export interface UnidadProgramada {
  id_unidad_temporal: string;
  inicio: string;
  fin: string;
  publicada: boolean;
}

export interface ProgramacionSesiones {
  unidades: UnidadProgramada[];
  cierresChat: { id: string; unidad: string | null; inicio: Date }[];
}

export abstract class SesionesProgramadasPort {
  abstract obtener(
    idUsuario: string,
    ahora: Date,
  ): Promise<ProgramacionSesiones>;
}

export type MetricasFuenteDiario =
  | { estado: 'DISPONIBLE'; metricas: MetricaDiarioAdherencia[] }
  | { estado: 'DESACTUALIZADO' | 'ACCESO_DENEGADO' };

export abstract class FuenteDiarioPort {
  abstract metricasActividad(
    idUsuario: string,
    desde: string,
    hasta: string,
  ): Promise<MetricasFuenteDiario>;
}

export abstract class ProgresionNarrativaPort {
  abstract obtener(
    idUsuario: string,
    idUnidad: string,
  ): Promise<ValorComponente>;
}

export abstract class TasaAperturaPort {
  abstract obtener(
    idUsuario: string,
    idUnidad: string,
  ): Promise<ValorComponente>;
}
