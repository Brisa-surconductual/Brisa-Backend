/** Para la bitácora: el mensaje de un error puede traer identificadores. */
export function codigoDeError(error: unknown): string {
  if (!(error instanceof Error)) return 'desconocido';
  const { codigo } = error as { codigo?: unknown };
  return typeof codigo === 'string' ? codigo : error.name;
}
