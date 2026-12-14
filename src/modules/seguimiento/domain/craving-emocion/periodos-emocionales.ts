import { moverDia } from '../consumo/frecuencia-consumo.calculador';
import type {
  AgrupacionEmocional,
  EntradaEmocional,
} from './indicadores-clinicos';

export function agruparPeriodosCalendario(
  entradas: readonly EntradaEmocional[],
  hoy: string,
  agrupacion: Exclude<AgrupacionEmocional, 'POR_UNIDAD_CRONOGRAMA'>,
) {
  const periodos = new Map<string, EntradaEmocional[]>([
    [referencia(hoy, agrupacion), []],
  ]);
  for (const entrada of entradas) {
    const periodo = referencia(entrada.fecha, agrupacion);
    const existentes = periodos.get(periodo);
    if (existentes) existentes.push(entrada);
    else periodos.set(periodo, [entrada]);
  }
  return periodos;
}

function referencia(
  fecha: string,
  agrupacion: Exclude<AgrupacionEmocional, 'POR_UNIDAD_CRONOGRAMA'>,
): string {
  if (agrupacion === 'MENSUAL') return fecha.slice(0, 7);
  if (agrupacion === 'DIARIO') return fecha;
  const dia = new Date(`${fecha}T00:00:00Z`).getUTCDay();
  return moverDia(fecha, -((dia + 6) % 7));
}
