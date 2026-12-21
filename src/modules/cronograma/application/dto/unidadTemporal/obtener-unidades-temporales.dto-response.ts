import {
  IsBoolean,
  IsDate,
  IsInt,
  IsNumber,
  IsString,
  Min,
} from 'class-validator';
import { UnidadTemporal } from '../../../domain/entities/unidad-temporal.entity';

export class ObtenerUnidadesTemporalesDtoResponse {
  @IsString()
  nombreCronograma!: string;

  @IsString()
  nombreUnidadTemporal!: string;

  @IsString()
  idUnidadTemporal!: string;

  @IsNumber()
  orden!: number;

  @IsBoolean()
  esUtilizadoPorUsuario!: boolean;

  @IsBoolean()
  tiene_historia!: boolean;

  @IsDate()
  fechaInicio!: Date;

  @IsDate()
  fechaFin!: Date;

  @IsDate()
  fechaCreacion!: Date;

  @IsDate()
  fechaActualizacion!: Date;

  @IsInt()
  @Min(0)
  cantidadContenidosAsociados!: number;

  static respuesta(
    unidadesTemporales: UnidadTemporal[],
    cantidadesPorUnidad: Map<string, number>,
  ): ObtenerUnidadesTemporalesDtoResponse[] {
    return unidadesTemporales.map((unidadTemporal) => {
      const response = new ObtenerUnidadesTemporalesDtoResponse();

      response.nombreCronograma = '';
      response.nombreUnidadTemporal = String(unidadTemporal.nombre);
      response.idUnidadTemporal = unidadTemporal.id_unidad_Temporal;
      response.orden = unidadTemporal.orden_unidad;
      response.esUtilizadoPorUsuario = unidadTemporal.utilizada_por_usuario;
      response.tiene_historia = unidadTemporal.tiene_historia;
      response.fechaInicio = unidadTemporal.fecha_inicio;
      response.fechaFin = unidadTemporal.fecha_fin;
      response.fechaCreacion = unidadTemporal.fecha_creacion;
      response.fechaActualizacion = unidadTemporal.fecha_actualizacion;
      // El conteo ya terminó bien: si la unidad no figura, no tiene asociaciones.
      response.cantidadContenidosAsociados =
        cantidadesPorUnidad.get(unidadTemporal.id_unidad_Temporal) ?? 0;

      return response;
    });
  }
}
