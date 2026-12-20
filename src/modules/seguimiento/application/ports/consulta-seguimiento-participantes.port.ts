import type { NivelSeguimiento } from './vista-cohorte.port';

export type TendenciaSeguimiento =
  'REDUCCION' | 'ESTABLE' | 'INCREMENTO' | 'NO_CALCULADA';
export interface AlertaSeguimiento {
  id_alerta: string;
  tipo_alerta: 'CRAVING_ELEVADO' | 'INACTIVIDAD';
  fuente_rf: 'RF-63' | 'RF-68';
  fecha_alerta: string;
  estado_senal: 'ACTIVA' | 'RESUELTA' | null;
}
export interface AlertasParticipanteSeguimiento {
  alertas: AlertaSeguimiento[];
  total: number;
}
export type IndicadorExpuesto =
  'ADHERENCIA_GLOBAL' | 'USO_DIARIO' | 'TENDENCIA_CONSUMO' | 'NIVEL_PROGRESO';
export type EstadosParticipanteSeguimiento = Partial<
  Record<
    IndicadorExpuesto,
    {
      estado: 'ACTUALIZADO' | 'CALCULANDO' | 'ERROR_CALCULO' | 'DESACTUALIZADO';
      fecha_ultimo_calculo: string | null;
    }
  >
>;
export interface ResumenParticipanteSeguimiento {
  estados: EstadosParticipanteSeguimiento;
  codigo_participante: string;
  adherencia: number | null;
  /** `null` si la última unidad cerrada no tuvo participación: no cuenta como INICIAL. */
  nivel: NivelSeguimiento | null;
  /** La última unidad cerrada no tuvo participación (RF-69). */
  sin_participacion: boolean;
  tendencia: TendenciaSeguimiento | null;
  dias: number | null;
  unidades_cerradas: number;
  fecha: Date;
  /** Sin atender y vigentes. */
  alertas: AlertaSeguimiento[];
  /** Atendidas en M-8 o resueltas: aparte, para que no cuenten como activas. */
  alertas_cerradas: AlertaSeguimiento[];
}
export interface UnidadParticipanteSeguimiento {
  orden_unidad: number;
  nombre_unidad: string;
  inicio: string;
  fin: string;
  nivel: NivelSeguimiento | null;
  sin_participacion: boolean;
  adherencia: number | null;
  craving: number | null;
  alertas: AlertaSeguimiento[];
}

export abstract class ConsultaSeguimientoParticipantesPort {
  abstract resumen(
    codigo: string,
  ): Promise<ResumenParticipanteSeguimiento | null>;
  abstract alertas(
    codigo: string,
    offset: number,
    limite: number,
  ): Promise<AlertasParticipanteSeguimiento | null>;
  abstract alerta(
    id: string,
  ): Promise<(AlertaSeguimiento & { codigo_participante: string }) | null>;
  abstract alertasActivasLote(
    codigos: string[],
  ): Promise<(AlertaSeguimiento & { codigo_participante: string })[]>;
  abstract historial(codigo: string): Promise<UnidadParticipanteSeguimiento[]>;
  abstract indicadoresLote(
    codigos: string[],
  ): Promise<ResumenParticipanteSeguimiento[]>;
}
