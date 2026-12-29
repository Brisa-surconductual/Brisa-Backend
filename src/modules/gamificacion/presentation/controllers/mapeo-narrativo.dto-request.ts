import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  ValidateNested,
  IsObject,
} from 'class-validator';
import { EstadoMapeo } from '../../domain/enums/estado-mapeo.enum';
import type { PropuestaMapeo } from '../../domain/policies/mapeo-narrativo.policy';

class VinculoDto {
  @IsUUID()
  id_unidad_temporal!: string;

  @IsUUID()
  id_capitulo_narrativo!: string;

  @IsInt()
  orden_ejecucion!: number;

  @IsOptional()
  @IsEnum(EstadoMapeo)
  estado_mapeo?: EstadoMapeo;
}

export class ConsultaMapeoDto {
  @IsOptional()
  @IsUUID()
  id_cronograma?: string;
}

export class MapeoNarrativoDto extends ConsultaMapeoDto {
  @IsOptional()
  @IsBoolean()
  reemplazar?: boolean;

  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => VinculoDto)
  mapeos!: VinculoDto[];

  aPropuesta(): PropuestaMapeo {
    return {
      cronograma: this.id_cronograma?.toLowerCase(),
      reemplazar: this.reemplazar,
      vinculos: this.mapeos.map((v) => ({
        unidad: v.id_unidad_temporal.toLowerCase(),
        capitulo: v.id_capitulo_narrativo.toLowerCase(),
        orden: v.orden_ejecucion,
        estado: v.estado_mapeo,
      })),
    };
  }
}
