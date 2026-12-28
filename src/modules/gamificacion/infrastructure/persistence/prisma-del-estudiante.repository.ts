import { PrismaGamificacionRepository } from './prisma-gamificacion.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export interface FiltroDelEstudiante {
  id_usuario: string;
}

/**
 * RF-118: base de los repositorios de M-06 con datos de un estudiante. Toda
 * consulta se arma con el filtro que entrega `delEstudiante`, que además
 * convierte los fallos técnicos en el modo degradado (503) del módulo.
 *
 * Cada subclase: pone el filtro al final del `where` (`{ ...otros, ...filtro }`)
 * y lo verifica en su prueba; y traduce dentro de la consulta los errores que
 * sean reglas (P2002, P2025) a excepciones de dominio, que se relanzan.
 */
export abstract class PrismaDelEstudianteRepository extends PrismaGamificacionRepository {
  protected async delEstudiante<T>(
    idUsuario: string,
    consulta: (filtro: FiltroDelEstudiante) => Promise<T>,
  ): Promise<T> {
    // En Prisma, { id_usuario: undefined } no filtra: devolvería datos de todos.
    if (typeof idUsuario !== 'string' || !UUID.test(idUsuario)) {
      throw new Error('Consulta de M-06 sin un id_usuario válido.');
    }
    return this.degradable(() => consulta({ id_usuario: idUsuario }));
  }
}
