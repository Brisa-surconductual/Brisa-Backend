import { Contenido } from '../entities/contenido.entity';

export interface EstadoCatalogoContenido {
  contenido: Contenido;
  /** Programación más antigua del contenido (un contenido puede estar en varios cronogramas). */
  idAsociacion: string | null;
  estadoCronograma: string | null;
  nombreUnidadTemporal: string | null;
  nombreCronograma: string | null;
  /** Todos los cronogramas donde está programado (uno por cronograma). */
  idsCronogramasAsociados: string[];
  cantidadRecursos: number;
  recursosListos: boolean;
}

export abstract class CatalogoContenidoRepository {
  abstract listar(): Promise<EstadoCatalogoContenido[]>;
}
