/** RF-172: plantilla fija de psicología; la única variable es el código (RF-52). */
export function textoNuevoEstudiante(codigoParticipante: string): string {
  return `Nuevo estudiante ingresado al programa, con el código: ${codigoParticipante}`;
}

const VIGENCIA_MS = 24 * 60 * 60 * 1000;

/** RF-97: segundos que quedan de las 24 h contadas desde el registro completo. */
export function segundosDeVigenciaRestantes(
  fechaRegistroCompleto: string,
  ahora = Date.now(),
): number {
  return Math.floor(
    (Date.parse(fechaRegistroCompleto) + VIGENCIA_MS - ahora) / 1000,
  );
}
