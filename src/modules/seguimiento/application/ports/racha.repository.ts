import type {
  CausaRuptura,
  EstadoRacha,
  ResultadoRacha,
} from '../../domain/racha/racha.calculador';

export type EstadoIndicadorRacha =
  'ACTUALIZADO' | 'CALCULANDO' | 'ERROR_CALCULO' | 'DESACTUALIZADO';

export interface LecturaRacha {
  racha_activa: number;
  estado_racha: EstadoRacha;
  maximo_historico_racha: number;
  fecha_ultimo_consumo: string | null;
  fecha_ultima_ruptura: string | null;
  causa_ultima_ruptura: CausaRuptura | null;
  estado_indicador: EstadoIndicadorRacha;
  fecha_ultimo_calculo: Date | null;
}

export interface TrazaRacha {
  parametros_usados: Record<string, unknown>;
  referencia_datos_fuente: Record<string, unknown>;
}

export abstract class RachaRepository {
  /** Máximo histórico persistido; 0 si el usuario aún no tiene registro. */
  abstract obtenerMaximo(idUsuario: string): Promise<number>;

  /**
   * Persiste la racha y registra las señales nuevas en una transacción. Una
   * señal ya registrada (misma serie) nunca se reemplaza ni se retira.
   */
  abstract guardar(
    idUsuario: string,
    ahora: Date,
    resultado: ResultadoRacha,
    traza: TrazaRacha,
  ): Promise<{ senalesNuevas: number }>;

  abstract leer(idUsuario: string): Promise<LecturaRacha>;
}
