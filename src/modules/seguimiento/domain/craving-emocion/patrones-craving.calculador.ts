import type { RegistroCraving } from './indicadores-clinicos';
import { agruparPromedios, nivelValido, picosPorPromedio } from './promedios';

export function PatronesCravingCalculador(
  registros: readonly RegistroCraving[],
  diarioSinNivel: number,
  minimo: number,
) {
  const validos = registros.flatMap((r) =>
    r.franja && r.dia_semana && (nivelValido(r.nivel) || r.nivel === 0)
      ? [{ franja: r.franja, dia: r.dia_semana, nivel: r.nivel }]
      : [],
  );
  const causa =
    validos.length < minimo
      ? ('DATOS_INSUFICIENTES' as const)
      : validos.every(({ nivel }) => nivel === 0)
        ? ('AUSENCIA_CRAVING_SIGNIFICATIVO' as const)
        : null;
  const horas = causa
    ? null
    : picosPorPromedio(
        agruparPromedios(
          validos,
          (r) => r.franja,
          (r) => r.nivel,
        ),
      );
  const dias = causa
    ? null
    : picosPorPromedio(
        agruparPromedios(
          validos,
          (r) => r.dia,
          (r) => r.nivel,
        ),
      );
  return {
    patron_hora_pico: horas?.grupos ?? [],
    promedio_craving_hora_pico: horas?.promedio ?? null,
    patron_dia_pico: dias?.grupos ?? [],
    promedio_craving_dia_pico: dias?.promedio ?? null,
    total_entradas_validas: validos.length,
    total_entradas_excluidas:
      registros.length - validos.length + diarioSinNivel,
    estado_calculo: causa ? 'NO_CALCULADA' : 'CALCULADA',
    causa,
  };
}
