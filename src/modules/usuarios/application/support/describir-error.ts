import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/**
 * Resume un fallo para la bitácora técnica. No incluye mensajes: pueden traer
 * datos del estudiante.
 */
export function describirError(error: unknown): Record<string, unknown> {
  if (error instanceof AggregateError) {
    return { error: error.name, fallos: error.errors.map(describirError) };
  }
  if (error instanceof ExcepcionDominio) {
    return {
      error: error.name,
      codigo: error.codigo,
      causa: error.cause instanceof Error ? error.cause.name : undefined,
    };
  }
  return { error: error instanceof Error ? error.name : 'desconocido' };
}
