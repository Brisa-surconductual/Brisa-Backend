import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { FaseNarrativa } from '../../domain/enums/fase-narrativa.enum';

const FASE_NO_VALIDA =
  'La fase indicada no es válida. Valores permitidos: INICIO, DESARROLLO, CIERRE.';

export class CrearCapituloDtoRequest {
  @IsEnum(FaseNarrativa, { message: FASE_NO_VALIDA })
  id_fase: FaseNarrativa;

  @IsInt()
  @Min(1)
  @Max(1000)
  orden_capitulo: number;
}

/** Cada campo es opcional, pero `null` no vale. */
export class ActualizarCapituloDtoRequest {
  @ValidateIf((_, valor) => valor !== undefined)
  @IsEnum(FaseNarrativa, { message: FASE_NO_VALIDA })
  id_fase?: FaseNarrativa;

  @ValidateIf((_, valor) => valor !== undefined)
  @IsInt()
  @Min(1)
  @Max(1000)
  orden_capitulo?: number;
}

export class ReordenarFaseDtoRequest {
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  capitulos: string[];
}
