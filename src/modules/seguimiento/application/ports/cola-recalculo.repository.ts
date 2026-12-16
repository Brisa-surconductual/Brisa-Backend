import type { Indicador } from './calculador-indicadores';

export type FuenteEvento =
  | 'NUEVA_SESION_CHAT'
  | 'ENTRADA_CHAT'
  | 'SOS_ACTIVADO'
  | 'NUEVA_ENTRADA_DIARIO'
  | 'RECALCULO_PROGRAMADO'
  | 'CIERRE_UNIDAD';
export type EstadoIndicador =
  'ACTUALIZADO' | 'CALCULANDO' | 'ERROR_CALCULO' | 'DESACTUALIZADO';
export type EstadoEjecucion = 'EXITOSO' | 'PARCIAL' | 'FALLIDO';

export interface TrabajoRecalculo {
  idTrabajo: string;
  idUsuario: string;
  fuentes: FuenteEvento[];
  idsRegistroOrigen: string[];
  intentos: number;
  fechaCreacion: Date;
}

export interface EjecucionRecalculo {
  idUsuario: string;
  fuente: FuenteEvento;
  idEventoOrigen: string | null;
  indicadores: Record<string, unknown>[];
  estado: EstadoEjecucion;
  duracionMs: number;
  error: string | null;
  revisionTecnica: boolean;
}

export abstract class ColaRecalculoRepository {
  abstract reclamar(): Promise<TrabajoRecalculo | null>;
  /** RF-56: la tabla de dependencias decide qué se recalcula y en qué orden. */
  abstract indicadoresPara(fuentes: FuenteEvento[]): Promise<Indicador[]>;
  abstract marcar(
    idUsuario: string,
    indicadores: Indicador[],
    estado: EstadoIndicador,
    error?: string,
  ): Promise<void>;
  /** Con `reintentarEnMs` nulo el trabajo se cierra aunque haya fallado. */
  abstract finalizar(
    idTrabajo: string,
    estado: EstadoEjecucion,
    error: string | null,
    reintentarEnMs: number | null,
  ): Promise<void>;
  abstract registrar(ejecucion: EjecucionRecalculo): Promise<void>;
  abstract recuperarColgados(
    antiguedadMs: number,
    maxIntentos: number,
  ): Promise<number>;
  /** Pasa a ERROR_CALCULO lo que un trabajo abandonado dejó CALCULANDO. */
  abstract marcarAbandonados(idUsuario: string, error: string): Promise<void>;
  abstract agendarCierre(idUsuario: string, fecha: Date | null): Promise<void>;
  abstract encolarCierresVencidos(): Promise<number>;
  /** Borra los trabajos finalizados; la bitácora conserva su historia. */
  abstract purgarFinalizados(): Promise<number>;
}
