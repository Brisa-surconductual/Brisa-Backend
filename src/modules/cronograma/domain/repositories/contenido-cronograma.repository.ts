import { AsignacionOrden } from '../../application/service/reordenar-contenido-temporal.service';
import { ContenidoCronograma } from '../entities/contenido-cronograma.entity';

export abstract class ContenidoCronogramaRepository {
  abstract crear(
    contenidoCronograma: ContenidoCronograma,
  ): Promise<ContenidoCronograma>;
  abstract obtnerPorIdUnidadTemporal(
    id_unidad_temporal: string,
  ): Promise<ContenidoCronograma[]>;
  /** Primera programación del contenido (un contenido puede estar en varios cronogramas). */
  abstract obtenerPorIdContenido(
    id_contenido: string,
  ): Promise<ContenidoCronograma | null>;
  /** Programación del contenido dentro de un cronograma (a lo sumo una). */
  abstract obtenerPorIdContenidoEnCronograma(
    id_contenido: string,
    id_cronograma: string,
  ): Promise<ContenidoCronograma | null>;
  abstract obtenerPorIdContenidoCronograma(
    id_contenido_cronograma: string,
  ): Promise<ContenidoCronograma | null>;
  abstract actualizarDisponibilidad(
    id_contenido_cronograma: string,
    fecha_inicio_disponibilidad: Date,
    fecha_fin_disponibilidad: Date,
  ): Promise<void>;
  abstract actualizarOrdenMasivo(
    asignaciones: AsignacionOrden[],
  ): Promise<void>;

  abstract crearConReordenamiento(
    contenidoCronograma: ContenidoCronograma,
    reordenamientoHermanas: AsignacionOrden[],
  ): Promise<ContenidoCronograma>;

  abstract eliminar(id_contenido_cronograma: string): Promise<void>;
  abstract existeContenidoParaUnidadTemporal(
    id_unidad_temporal: string,
  ): Promise<boolean>;
  /** Asociaciones por unidad; las unidades sin asociaciones no aparecen en el mapa. */
  abstract contarPorUnidadesTemporales(
    idsUnidades: string[],
  ): Promise<Map<string, number>>;
  abstract obtenerContenidosConRecursosPorUnidadTemporal(
    id_unidad_temporal: string,
  ): Promise<any[]>;
}
