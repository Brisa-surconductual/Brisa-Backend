import { moverDia } from '../consumo/frecuencia-consumo.calculador';

export const VERSION_RACHA = 'RF-59_v2.3';

export type ClasificacionDia =
  'CONSUMO' | 'SIN_VAPEO_REPORTADO' | 'INTERACCION_SIN_REPORTE' | 'AUSENCIA';

export type EstadoRacha = 'ACTIVA' | 'EN_PAUSA' | 'SIN_RACHA';
export type CausaRuptura = 'CONSUMO' | 'AUSENCIA_PROLONGADA';

/** Valor representativo de FRECUENCIA_VAPEO de un día (mapa de RF-57, ya sin reportes fuera de rango). */
export interface ReporteDiaRacha {
  fecha: string;
  valor: number;
}

export interface EntradaRacha {
  /** Día de cálculo en UTC-5 (`YYYY-MM-DD`). El cálculo nunca lee el reloj. */
  fechaCalculo: string;
  /** Inicio del programa (RF-17): referencia si nunca hubo consumo. */
  inicioPrograma: string;
  reportes: readonly ReporteDiaRacha[];
  /** Días (UTC-5) con sesión de chat, entrada del diario o interacción de M-06. */
  diasConInteraccion: readonly string[];
  /** `AUSENCIA_RUPTURA_RACHA` de RF-79. */
  diasAusenciaRuptura: number;
  /** Máximo ya persistido; nunca disminuye. */
  maximoPrevio: number;
}

export interface SenalRachaCalculada {
  fecha_dia_ausencia: string;
  racha_en_pausa: number;
}

export interface ResultadoRacha {
  racha_activa: number;
  estado_racha: EstadoRacha;
  maximo_historico_racha: number;
  fecha_ultimo_consumo: string | null;
  fecha_ultima_ruptura: string | null;
  causa_ultima_ruptura: CausaRuptura | null;
  dias_ausencia_en_racha: number;
  ultimo_dia_evaluado: string | null;
  senales: SenalRachaCalculada[];
}

/**
 * RF-59 v2.3. Función pura: recorre los días desde el inicio del programa hasta
 * el último día cerrado, más el día en curso solo si ya tiene reporte. El
 * mismo conjunto de datos y la misma fecha de cálculo dan el mismo resultado.
 */
export function RachaCalculador(entrada: EntradaRacha): ResultadoRacha {
  const valores = new Map<string, number>();
  for (const { fecha, valor } of entrada.reportes) valores.set(fecha, valor);
  const interacciones = new Set(entrada.diasConInteraccion);

  let racha = 0;
  let maximo = Math.max(0, entrada.maximoPrevio);
  let ausencias = 0;
  let ultimoConsumo: string | null = null;
  let ultimaRuptura: string | null = null;
  let causa: CausaRuptura | null = null;
  let ultimoEvaluado: string | null = null;
  const senales: SenalRachaCalculada[] = [];

  for (
    let dia = entrada.inicioPrograma;
    dia <= entrada.fechaCalculo;
    dia = moverDia(dia, 1)
  ) {
    const valor = valores.get(dia);
    // El día en curso sin reporte queda pendiente: nunca es ausencia.
    if (dia === entrada.fechaCalculo && valor === undefined) break;
    ultimoEvaluado = dia;

    const clase = clasificar(valor, interacciones.has(dia));
    if (clase === 'CONSUMO') {
      racha = 0;
      ausencias = 0;
      ultimoConsumo = dia;
      ultimaRuptura = dia;
      causa = 'CONSUMO';
    } else if (clase === 'SIN_VAPEO_REPORTADO') {
      racha += 1;
      ausencias = 0;
      maximo = Math.max(maximo, racha);
    } else if (clase === 'INTERACCION_SIN_REPORTE') {
      ausencias = 0;
    } else {
      ausencias += 1;
      if (ausencias === 1 && racha > 0)
        senales.push({ fecha_dia_ausencia: dia, racha_en_pausa: racha });
      if (ausencias >= entrada.diasAusenciaRuptura && racha > 0) {
        racha = 0;
        ultimaRuptura = dia;
        causa = 'AUSENCIA_PROLONGADA';
      }
    }
  }

  // La señal avisa de una pausa vigente: no se emite para series pasadas ni
  // para una que ya se rompió (evita avisos obsoletos al recalcular historia).
  const serieAbierta = ausencias > 0 && racha > 0;
  return {
    racha_activa: racha,
    estado_racha:
      racha === 0 ? 'SIN_RACHA' : ausencias > 0 ? 'EN_PAUSA' : 'ACTIVA',
    maximo_historico_racha: maximo,
    fecha_ultimo_consumo: ultimoConsumo,
    fecha_ultima_ruptura: ultimaRuptura,
    causa_ultima_ruptura: causa,
    dias_ausencia_en_racha: ausencias,
    ultimo_dia_evaluado: ultimoEvaluado,
    senales: serieAbierta ? senales.slice(-1) : [],
  };
}

export function clasificar(
  valor: number | undefined,
  hayInteraccion: boolean,
): ClasificacionDia {
  if (valor !== undefined) return valor > 0 ? 'CONSUMO' : 'SIN_VAPEO_REPORTADO';
  return hayInteraccion ? 'INTERACCION_SIN_REPORTE' : 'AUSENCIA';
}
