export const VERSION_FRECUENCIA_CONSUMO = 'RF-57_v1.3';

export type EstadoUnidadConsumo =
  'ASIGNADA' | 'SIN_CRONOGRAMA' | 'PROVISIONAL' | 'PROGRAMA_COMPLETADO';

export interface ReporteConsumo {
  fecha: string;
  capturado: Date;
  valor: number;
  id_sesion: string;
  id_interaccion: string;
  id_unidad_temporal: string | null;
  /** Se respondió con la unidad de la pregunta ya terminada. */
  unidad_terminada: boolean;
  estado_unidad: EstadoUnidadConsumo;
  fuera_de_rango: boolean;
}

export interface UnidadConsumo {
  id_unidad_temporal: string;
  nombre_unidad: string;
  orden_unidad: number;
  inicio: string;
  fin: string;
}

export interface FrecuenciaDiaria extends ReporteConsumo {
  tipo_reporte: 'EXPLICITO_POSITIVO' | 'EXPLICITO_CERO';
  multiples_reportes: boolean;
}

export interface FrecuenciaUnidad {
  id_unidad_temporal: string;
  promedio: number | null;
  dias_reportados: number;
  dias_sin_reporte: number;
  excluidos: number;
  estado: 'CALCULADA' | 'NO_CALCULADA';
}

const DIA_MS = 86_400_000;

export function diaColombia(fecha: Date): string {
  return new Date(fecha.getTime() - 18_000_000).toISOString().slice(0, 10);
}

export function moverDia(fecha: string, dias: number): string {
  return new Date(Date.parse(fecha) + dias * DIA_MS).toISOString().slice(0, 10);
}

export function diasTranscurridos(unidad: UnidadConsumo, hoy: string): number {
  const hasta = unidad.fin < hoy ? unidad.fin : hoy;
  return Math.max(
    0,
    (Date.parse(hasta) - Date.parse(unidad.inicio)) / DIA_MS + 1,
  );
}

/** RF-57: manda la captura más reciente; el id desempata. */
function esPosterior(
  reporte: ReporteConsumo,
  previo: ReporteConsumo | undefined,
): boolean {
  if (!previo) return true;
  const orden = reporte.capturado.getTime() - previo.capturado.getTime();
  return (
    orden > 0 || (orden === 0 && reporte.id_interaccion > previo.id_interaccion)
  );
}

export function FrecuenciaConsumoCalculador(
  reportes: readonly ReporteConsumo[],
  unidades: readonly UnidadConsumo[],
  maximo: number,
  hoy: string,
) {
  const porDia = new Map<string, FrecuenciaDiaria>();
  // RF-57: el día del cambio de unidad puede tener reportes de las dos; cada
  // una promedia el último de los suyos.
  const porUnidadYDia = new Map<string, ReporteConsumo>();
  const contradictorios = new Set<string>();
  const excluidos: ReporteConsumo[] = [];
  for (const reporte of reportes) {
    if (reporte.fecha > hoy) continue;
    // La frecuencia preguntada en una unidad ya terminada no cuenta.
    if (reporte.unidad_terminada) continue;
    if (
      reporte.fuera_de_rango ||
      !Number.isInteger(reporte.valor) ||
      reporte.valor < 0 ||
      reporte.valor > maximo
    ) {
      excluidos.push(reporte);
      continue;
    }
    const clave = `${reporte.id_unidad_temporal}|${reporte.fecha}`;
    if (esPosterior(reporte, porUnidadYDia.get(clave)))
      porUnidadYDia.set(clave, reporte);
    const previo = porDia.get(reporte.fecha);
    if (previo && reporte.valor !== previo.valor)
      contradictorios.add(reporte.fecha);
    if (!previo || esPosterior(reporte, previo)) {
      porDia.set(reporte.fecha, {
        ...reporte,
        tipo_reporte:
          reporte.valor === 0 ? 'EXPLICITO_CERO' : 'EXPLICITO_POSITIVO',
        multiples_reportes: previo !== undefined,
      });
    } else {
      previo.multiples_reportes = true;
    }
  }

  const diarias = [...porDia.values()].sort((a, b) =>
    a.fecha.localeCompare(b.fecha),
  );
  const frecuencias: FrecuenciaUnidad[] = unidades
    .filter((u) => u.inicio <= hoy)
    .map((unidad) => {
      const dias = [...porUnidadYDia.values()].filter(
        (d) => d.id_unidad_temporal === unidad.id_unidad_temporal,
      );
      const total = dias.reduce((suma, d) => suma + d.valor, 0);
      const promedio =
        dias.length === 0
          ? null
          : Math.round((100 * total) / dias.length) / 100;
      return {
        id_unidad_temporal: unidad.id_unidad_temporal,
        promedio,
        dias_reportados: dias.length,
        dias_sin_reporte: Math.max(
          0,
          diasTranscurridos(unidad, hoy) -
            // El día del cambio cae fuera de las fechas de la que termina.
            dias.filter(
              (d) => d.fecha >= unidad.inicio && d.fecha <= unidad.fin,
            ).length,
        ),
        excluidos: excluidos.filter(
          (r) => r.id_unidad_temporal === unidad.id_unidad_temporal,
        ).length,
        estado: promedio === null ? 'NO_CALCULADA' : 'CALCULADA',
      };
    });
  return {
    diarias,
    frecuencias,
    excluidos,
    contradictorios: [...contradictorios].sort(),
  };
}
