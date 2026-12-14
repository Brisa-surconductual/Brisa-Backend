import type { EntradaEmocional } from './indicadores-clinicos';

export function DistribucionEmocionalCalculador(
  entradas: readonly EntradaEmocional[],
) {
  const conteos = new Map<string, Map<number, number>>();
  let total = 0;
  for (const entrada of entradas) {
    if (!entrada.codigo) continue;
    const versiones = conteos.get(entrada.codigo) ?? new Map<number, number>();
    versiones.set(
      entrada.version_catalogo,
      (versiones.get(entrada.version_catalogo) ?? 0) + 1,
    );
    conteos.set(entrada.codigo, versiones);
    total++;
  }

  const categorias = Array.from(conteos, ([categoria, versiones]) => {
    const n_entradas = Array.from(versiones.values()).reduce(
      (suma, n) => suma + n,
      0,
    );
    return {
      categoria,
      n_entradas,
      decimas: Math.floor((n_entradas * 1000) / total),
      resto: (n_entradas * 1000) % total,
    };
  }).sort(
    (a, b) => b.resto - a.resto || a.categoria.localeCompare(b.categoria, 'es'),
  );
  const faltantes = total
    ? 1000 - categorias.reduce((suma, c) => suma + c.decimas, 0)
    : 0;
  const distribucion = categorias
    .map(({ categoria, n_entradas, decimas }, i) => ({
      categoria,
      n_entradas,
      porcentaje: (decimas + Number(i < faltantes)) / 10,
    }))
    .sort((a, b) => a.categoria.localeCompare(b.categoria, 'es'));
  const definidas = distribucion.filter((c) => c.categoria !== 'NO_SEGURO');
  const maximo = Math.max(0, ...definidas.map((c) => c.n_entradas));
  const estado_predominante = definidas
    .filter((c) => c.n_entradas === maximo)
    .map((c) => c.categoria);

  return {
    distribucion,
    estado_predominante,
    causa_predominante:
      total === 0
        ? 'DATOS_INSUFICIENTES'
        : maximo === 0
          ? 'SIN_CATEGORIAS_DEFINIDAS'
          : null,
    total_entradas: total,
    total_entradas_excluidas: entradas.length - total,
    conteos_por_version_catalogo: Object.fromEntries(
      Array.from(conteos, ([categoria, versiones]) => [
        categoria,
        Object.fromEntries(versiones),
      ]),
    ),
  };
}
