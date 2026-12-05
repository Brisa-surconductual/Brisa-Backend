const FECHA_CALENDARIO_BOGOTA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const MS_POR_DIA = 86_400_000;

/** Fecha calendario de Colombia (`YYYY-MM-DD`) en la que cae un instante. */
export function fechaCalendarioBogota(instante: Date): string {
  return FECHA_CALENDARIO_BOGOTA.format(instante);
}

/** El programa empieza el día de su fecha de inicio, en hora de Colombia. */
export function programaYaEmpezo(fechaInicio: string, hoy: string): boolean {
  return fechaInicio <= hoy;
}

/**
 * El programa de una cohorte no puede terminar antes de empezar (RF-124).
 * Las fechas llegan como `YYYY-MM-DD`, por lo que la comparación léxica es
 * equivalente a la cronológica.
 */
export function esRangoFechasProgramaValido(
  fechaInicio: string,
  fechaFin: string,
): boolean {
  return fechaFin >= fechaInicio;
}

/** Días calendario de `desde` a `hasta` (ambas `YYYY-MM-DD`). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round(
    (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) /
      MS_POR_DIA,
  );
}

/** `fecha` (`YYYY-MM-DD`) desplazada `dias` días calendario. */
export function sumarDias(fecha: string, dias: number): string {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * MS_POR_DIA)
    .toISOString()
    .slice(0, 10);
}
