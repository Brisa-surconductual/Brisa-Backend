import type {
  ActividadDiariaSeguimiento,
  CategoriaDatosDiario,
  EntradaSeguimientoDiario,
  PeriodoEfectivoSeguimiento,
} from '../results/datos-diario-seguimiento';
import type { MetricaSemanalDiario } from '../results/metricas-semanales-diario';

export type ResultadoAuditoriaSeguimiento =
  'EXITOSA' | 'PARCIAL' | 'DENEGADA' | 'FALLIDA';

/** Metadatos comunes de toda solicitud de exposición (RF-51, trazabilidad). */
export interface ContextoAuditoriaSeguimiento {
  idModulo: string | null;
  idUsuario: string | null;
  periodoSolicitado: {
    periodo_inicio: string | null;
    periodo_fin: string | null;
  };
  categoriasSolicitadas: CategoriaDatosDiario[] | null;
  marcaTemporalExposicion: Date;
}

export type EstadoTitularSeguimiento =
  'VIGENTE' | 'NO_ENCONTRADO' | 'CONSENTIMIENTO_NO_VIGENTE';

export interface LecturaSeguimientoDiario {
  idUsuario: string;
  periodo: { inicio: string | null; fin: string | null };
  categorias: CategoriaDatosDiario[];
  /** Si viene, solo esa entrada y sin recorte por período. */
  idEntrada: string | null;
  auditoria: ContextoAuditoriaSeguimiento;
}

export interface MetricasLeidasDiario {
  total_dias_activos: number;
  racha_activa: number;
  racha_maxima_historica: number;
  marca_temporal_calculo: string | null;
  calculo_completo: boolean;
  metricas_vigentes: boolean;
  entradas_sin_reflejo_en_metricas: number;
  /** Todas las unidades calculadas por RF-50; el caso de uso filtra. */
  semanales: MetricaSemanalDiario[];
}

export interface DatosLeidosDiario {
  periodo: PeriodoEfectivoSeguimiento;
  /** null si no se pidió DATOS_ESTRUCTURADOS. */
  entradas: EntradaSeguimientoDiario[] | null;
  /** null si no se pidió METRICAS_ACTIVIDAD. */
  indice: ActividadDiariaSeguimiento[] | null;
  /** null si no se pidió; NO_DISPONIBLES si falló el repositorio de métricas. */
  metricas: MetricasLeidasDiario | 'NO_DISPONIBLES' | null;
}

export abstract class DatosDiarioSeguimientoRepository {
  /** id_modulo del módulo interno activo con ese código, o null. */
  abstract buscarModuloActivo(codigo: string): Promise<string | null>;

  abstract verificarTitular(
    idUsuario: string,
  ): Promise<EstadoTitularSeguimiento>;

  /**
   * Lectura consistente (una transacción) que registra la exposición exitosa o
   * parcial en la misma transacción. Devuelve null si el consentimiento dejó de
   * estar vigente. Los fallos técnicos se propagan (el caso de uso los audita).
   */
  abstract leer(
    lectura: LecturaSeguimientoDiario,
  ): Promise<DatosLeidosDiario | null>;

  /** Registra rechazos y fallos. Nunca lanza: un fallo queda en el log. */
  abstract auditarRechazo(
    contexto: ContextoAuditoriaSeguimiento,
    resultado: Extract<ResultadoAuditoriaSeguimiento, 'DENEGADA' | 'FALLIDA'>,
    motivo: string,
  ): Promise<void>;
}
