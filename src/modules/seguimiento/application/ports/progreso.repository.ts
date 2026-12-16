import type { LogroCumplido } from '../../domain/progreso/logros.evaluador';
import type { TendenciaPuntaje } from '../../domain/progreso/puntaje-progreso.calculador';

export interface UnidadPorCerrar {
  id_unidad_temporal: string;
  orden_unidad: number;
  /** El cierre ya existe: solo falta completar la cadena RF-69 → RF-74. */
  cerrada: boolean;
}

/** Valores definitivos de la unidad; `null` si todavía no existe el valor DEFINITIVO. */
export interface FuentesPuntaje {
  tendencia: { valor: TendenciaPuntaje } | null;
  adherencia: { indice: number | null } | null;
  distribucion: { categoria: string; n_entradas: number }[];
  racha_activa: number;
}

export interface FuentesLogros {
  racha_activa: number | null;
  frecuencia_unidad: number | null;
  adherencia_sesiones: number | null;
  dias_con_entrada: number | null;
  episodios_unidad: number | null;
  /** `null` si no hay unidad anterior. */
  episodios_anterior: number | null;
}

export interface CierreExistente {
  sin_participacion: boolean;
  racha_al_cierre: number;
  nivel: string | null;
  /** Puntaje ya guardado; los logros de cierre se reintentan con él. */
  puntaje: number | null;
}

export interface Traza {
  version_regla: string;
  parametros_usados: Record<string, unknown>;
  referencia_datos_fuente: Record<string, unknown>;
}

export interface PuntajeAGuardar extends Traza {
  puntaje: number | null;
  causa: string | null;
  valor_consumo: number | null;
  valor_adherencia: number | null;
  valor_emocional: number | null;
  pesos_utilizados: Record<string, number>;
  tabla_puntaje_utilizada: Record<string, number>;
  indicadores_incluidos: string[];
  observacion_calculo: string | null;
}

export interface NivelAGuardar extends Traza {
  nivel: string;
  causa: string | null;
  puntaje: number | null;
  rangos_aplicados: unknown[];
}

export interface CierreAGuardar {
  idUsuario: string;
  idUnidad: string;
  racha: number;
  sinParticipacion: boolean;
  ahora: Date;
  puntaje: PuntajeAGuardar;
  nivel: NivelAGuardar;
}

export interface PlantillaVigente {
  version: number;
  texto: string;
  provisional: boolean;
}

export interface LogroCatalogo {
  codigo: string;
  nombre: string;
  descripcion: string;
  alcanzado: boolean;
  fecha_cumplimiento: string | null;
  condicion: string | null;
}

export interface UltimoCierre {
  id_unidad_temporal: string;
  nombre_unidad: string;
  orden_unidad: number;
  fecha_cierre: string;
  puntaje: number | null;
  causa: string | null;
  nivel: string | null;
  sin_participacion: boolean;
  retroalimentacion: {
    mensaje: string;
    version_plantilla: number;
    provisional: boolean;
  } | null;
  logros: { codigo: string; nombre: string; descripcion: string }[];
}

/** RF-69, RF-70, RF-72 y RF-74: persistencia del progreso al cierre de la unidad. */
export abstract class ProgresoRepository {
  /** Unidades terminadas sin cierre, más las cerradas con la cadena incompleta, en orden. */
  abstract unidadesPorCerrar(
    idUsuario: string,
    ahora: Date,
  ): Promise<UnidadPorCerrar[]>;
  abstract cierreExistente(
    idUsuario: string,
    idUnidad: string,
  ): Promise<CierreExistente | null>;
  abstract fuentesPuntaje(
    idUsuario: string,
    idUnidad: string,
  ): Promise<FuentesPuntaje>;
  abstract fuentesLogros(
    idUsuario: string,
    idUnidad: string | null,
  ): Promise<FuentesLogros>;
  /** Cierre, puntaje y nivel en una sola transacción; repetirlo no cambia nada. */
  abstract registrarCierre(datos: CierreAGuardar): Promise<boolean>;
  /** Devuelve los códigos que se alcanzaron por primera vez. */
  abstract registrarLogros(
    idUsuario: string,
    idUnidad: string | null,
    logros: LogroCumplido[],
    traza: Traza,
    ahora: Date,
  ): Promise<string[]>;
  abstract plantillaVigente(nivel: string): Promise<PlantillaVigente | null>;
  abstract registrarRetroalimentacion(
    idUsuario: string,
    idUnidad: string,
    nivel: string,
    plantilla: PlantillaVigente,
    traza: Traza,
    ahora: Date,
  ): Promise<boolean>;
  abstract catalogoLogros(idUsuario: string): Promise<LogroCatalogo[]>;
  abstract ultimoCierre(idUsuario: string): Promise<UltimoCierre | null>;
}
