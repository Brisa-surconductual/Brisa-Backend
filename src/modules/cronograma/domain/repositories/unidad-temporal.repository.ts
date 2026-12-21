import { AsignacionOrdenUnidad } from "../../application/service/reordenar-unidad-temporal.service";
import {UnidadTemporal} from "../entities/unidad-temporal.entity";

export abstract class UnidadTemporalRepository {
    abstract crearUnidadTemporal(unidadTemporal: UnidadTemporal): Promise<UnidadTemporal>;
    abstract obtenerPorCronograma(id_cronograma: string): Promise<UnidadTemporal[]>;
    abstract obtnerIdCronogramaPorIdUnidadTemporal(id_unidad_temporal: string): Promise<string>;
    abstract obtenerPorIdUnidadTemporal(id_unidad_temporal: string): Promise<UnidadTemporal | null>;
    abstract actualizarUnidadTemporal(unidadTemporal: UnidadTemporal): Promise<UnidadTemporal>;
    abstract actualizarConReordenamiento( unidadActualizada: UnidadTemporal, reordenamientoHermanas: AsignacionOrdenUnidad[], tieneHistoria?: boolean, ): Promise<UnidadTemporal>;
    abstract actualizarHistoria(idUnidad: string, tieneHistoria: boolean): Promise<UnidadTemporal>;
    abstract eliminarConReordenamiento( idUnidadTemporal: string, reordenamientoHermanas: AsignacionOrdenUnidad[], ): Promise<void>;
    abstract obtenerUnidadesTemporalesPorIdCronograma(id_cronograma: string): Promise<UnidadTemporal[]>;
    abstract crearConReordenamiento( nidadTemporal: UnidadTemporal, reordenamientoHermanas: AsignacionOrdenUnidad[], ): Promise<UnidadTemporal>;
}
