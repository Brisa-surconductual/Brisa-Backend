import { IsString } from "class-validator";
import { UnidadTemporal } from '../../../domain/entities/unidad-temporal.entity';
import { HistoriaUnidadDtoResponse } from './actualizar-historia-unidad.dto';


export class ActualizarUnidadTemporalDtoResponse {
    @IsString()
    idUnidadTemporal!: string;

    id_unidad_temporal?: string;
    nombre_unidad?: string;
    tiene_historia?: boolean;

    static respuesta(idUnidadTemporal: string, unidad?: UnidadTemporal): ActualizarUnidadTemporalDtoResponse {
        const response = new ActualizarUnidadTemporalDtoResponse();
        response.idUnidadTemporal = "Unidad temporal actualizada con exito: " + idUnidadTemporal;
        return unidad ? Object.assign(response, HistoriaUnidadDtoResponse.desde(unidad)) : response;
    }

}
