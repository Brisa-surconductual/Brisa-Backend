interface Muestra {
  sumaCentesimas: number;
  n: number;
}

export function agruparPromedios<T>(
  registros: readonly T[],
  grupo: (registro: T) => string,
  valor: (registro: T) => number,
): Map<string, Muestra> {
  const grupos = new Map<string, Muestra>();
  for (const registro of registros) {
    const clave = grupo(registro);
    const muestra = grupos.get(clave) ?? { sumaCentesimas: 0, n: 0 };
    muestra.sumaCentesimas += Math.round(valor(registro) * 100);
    muestra.n++;
    grupos.set(clave, muestra);
  }
  return grupos;
}

export function promedioHalfUp({ sumaCentesimas, n }: Muestra): number {
  return Math.floor((2 * sumaCentesimas + n) / (2 * n)) / 100;
}

export function picosPorPromedio(grupos: Map<string, Muestra>) {
  let maximo: Muestra = { sumaCentesimas: -1, n: 1 };
  let gruposPico: string[] = [];
  for (const [grupo, valor] of grupos) {
    const diferencia =
      valor.sumaCentesimas * maximo.n - maximo.sumaCentesimas * valor.n;
    if (diferencia > 0) {
      maximo = valor;
      gruposPico = [grupo];
    } else if (diferencia === 0) {
      gruposPico.push(grupo);
    }
  }
  return {
    grupos: gruposPico.sort(),
    promedio: gruposPico.length ? promedioHalfUp(maximo) : null,
  };
}

export function nivelValido(nivel: number | null): nivel is number {
  return nivel !== null && Number.isFinite(nivel) && nivel >= 1 && nivel <= 5;
}
