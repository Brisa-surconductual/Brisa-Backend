import { TendenciaConsumoCalculador } from '../consumo/tendencia-consumo.calculador';
import type { RegistroCraving } from './indicadores-clinicos';
import { nivelValido, promedioHalfUp } from './promedios';

export function PromedioCravingUnidadCalculador(
  registros: readonly RegistroCraving[],
  diarioSinNivel: number,
) {
  let sumaCentesimas = 0;
  let n_diario = 0;
  let n_chat = 0;
  for (const { nivel, fuente } of registros) {
    if (!nivelValido(nivel)) continue;
    sumaCentesimas += Math.round(nivel * 100);
    if (fuente === 'CHAT') n_chat++;
    else n_diario++;
  }
  const n = n_chat + n_diario;
  return {
    promedio: n ? promedioHalfUp({ sumaCentesimas, n }) : null,
    causa_promedio: n ? null : 'DATOS_INSUFICIENTES',
    n_diario,
    n_chat,
    total_registros: n,
    total_entradas_excluidas: registros.length - n + diarioSinNivel,
  };
}

export function TendenciaCravingUnidadCalculador(
  actual: number | null,
  anterior: number | null,
  umbral: number,
) {
  const tendencia = TendenciaConsumoCalculador(actual, anterior, false, umbral);
  return {
    tendencia: tendencia.valor,
    variacion_porcentual: tendencia.variacion_porcentual,
    causa_tendencia:
      actual === null
        ? 'DATOS_INSUFICIENTES'
        : anterior === null
          ? 'PERIODO_SIN_REFERENCIA'
          : tendencia.causa,
  };
}
