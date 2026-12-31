import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { TipoRecursoBrisa } from '../../domain/enums/tipo-recurso-brisa.enum';
import { EtapaBrisa } from '../../domain/enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../../domain/enums/expresion-brisa.enum';

function opcional({ value }: TransformFnParams): unknown {
  if (typeof value !== 'string') return value;
  const texto = value.trim();
  return texto === 'null' || texto === '' ? null : texto;
}

export class FiltroRecursosDto {
  @IsOptional()
  @IsEnum(TipoRecursoBrisa)
  tipo_recurso?: TipoRecursoBrisa;
}

export class CrearRecursoDto {
  @IsEnum(TipoRecursoBrisa)
  tipo_recurso!: TipoRecursoBrisa;

  @IsOptional()
  @IsUUID()
  id_recurso?: string;

  @Transform(opcional)
  @IsOptional()
  @IsEnum(EtapaBrisa)
  id_etapa?: EtapaBrisa;

  @Transform(opcional)
  @IsOptional()
  @IsEnum(ExpresionBrisa)
  expresion?: ExpresionBrisa;

  @Transform(opcional)
  @IsOptional()
  @IsString()
  @MaxLength(250)
  texto_alternativo?: string;

  @Transform(opcional)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  nombre?: string;
}

export class VersionRecursoDto {
  @IsOptional()
  @IsString()
  @Matches(/^[1-9][0-9]{0,8}$/)
  version_recurso?: string;
}
