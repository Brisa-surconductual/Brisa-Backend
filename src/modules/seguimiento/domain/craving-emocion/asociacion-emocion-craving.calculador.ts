import type { EntradaEmocional } from './indicadores-clinicos';
import {
  agruparPromedios,
  nivelValido,
  picosPorPromedio,
  promedioHalfUp,
} from './promedios';

export function AsociacionEmocionCravingCalculador(
  entradas: readonly EntradaEmocional[],
  minimo: number,
) {
  const validas = entradas.flatMap(({ codigo, nivel, deseo_no_seguro }) =>
    codigo && codigo !== 'NO_SEGURO' && !deseo_no_seguro && nivelValido(nivel)
      ? [{ codigo, nivel }]
      : [],
  );
  const calculada = validas.length >= minimo;
  const grupos = agruparPromedios(
    calculada ? validas : [],
    (r) => r.codigo,
    (r) => r.nivel,
  );
  const pico = picosPorPromedio(grupos);
  return {
    promedio_por_categoria: Object.fromEntries(
      Array.from(grupos, ([categoria, muestra]) => [
        categoria,
        {
          promedio_craving: promedioHalfUp(muestra),
          n_entradas_categoria: muestra.n,
        },
      ]),
    ),
    categoria_mayor: pico.grupos,
    promedio_maximo: pico.promedio,
    minimo_utilizado: minimo,
    observacion:
      grupos.size === 1
        ? 'La asociación se basa en una sola categoría emocional.'
        : null,
    total_entradas_analizadas: validas.length,
    total_entradas_excluidas: entradas.length - validas.length,
    estado_calculo: calculada ? 'CALCULADA' : 'NO_CALCULADA',
    causa: calculada ? null : 'DATOS_INSUFICIENTES',
  };
}
