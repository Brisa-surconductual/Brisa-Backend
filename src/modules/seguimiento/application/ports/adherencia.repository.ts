import type {
  AdherenciaGlobalCalculador,
  AdherenciaSesionesCalculador,
  ComponentesAdherencia,
  PesosAdherencia,
  ReferenciaDiario,
  UsoDiarioCalculador,
} from '../../domain/adherencia/adherencia.calculadores';

export interface SesionConsolidadaAdherencia {
  id_sesion: string;
  id_unidad_temporal: string | null;
}

export interface AdherenciaUnidad {
  idUnidad: string;
  sesiones: ReturnType<typeof AdherenciaSesionesCalculador> | null;
  diario: ReturnType<typeof UsoDiarioCalculador> | null;
  componentes: ComponentesAdherencia;
  global: ReturnType<typeof AdherenciaGlobalCalculador>;
  tipoValor: 'PROVISIONAL' | 'DEFINITIVO';
}

export interface CalculoAdherencia {
  unidades: AdherenciaUnidad[];
  pesos: Readonly<PesosAdherencia>;
  referenciaDiario: ReferenciaDiario;
  chatPendiente: boolean;
  diarioDesactualizado: boolean;
  reintentar: boolean;
  proximoCierre: Date | null;
}

export interface ResultadoAdherenciaGlobal {
  codigo_indicador: 'RF-67';
  id_usuario: string;
  id_unidad_temporal: string;
  indice_adherencia_global: number | null;
  causa?: 'INDICADORES_FUENTE_NO_DISPONIBLES';
  componentes: ComponentesAdherencia;
  pesos_efectivos: Partial<PesosAdherencia>;
  observacion_calculo: string | null;
  tipo_valor: AdherenciaUnidad['tipoValor'];
  version_regla: string;
  timestamp_calculo: string;
}

export abstract class AdherenciaRepository {
  abstract obtenerSesiones(
    idUsuario: string,
    ahora: Date,
  ): Promise<SesionConsolidadaAdherencia[]>;
  /** Persiste las unidades no definitivas; devuelve las que cambiaron. */
  abstract guardar(
    idUsuario: string,
    ahora: Date,
    calculo: CalculoAdherencia,
  ): Promise<string[]>;
  abstract obtenerGlobal(
    idUsuario: string,
    idUnidad: string,
  ): Promise<ResultadoAdherenciaGlobal | null>;
}
