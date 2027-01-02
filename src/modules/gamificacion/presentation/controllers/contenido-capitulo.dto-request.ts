import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { EtapaBrisa } from '../../domain/enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../../domain/enums/expresion-brisa.enum';
import type { Semana } from '../../domain/policies/contenido-capitulo.policy';

export class OpcionesCapituloDto {
  @IsOptional()
  @IsUUID()
  id_unidad_temporal?: string;

  @IsOptional()
  @IsEnum(EtapaBrisa)
  id_etapa_brisa?: EtapaBrisa;
}

export class ContenidoCapituloDto extends OpcionesCapituloDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  titulo_capitulo?: string;

  @IsOptional()
  @IsString()
  texto_historia?: string;

  @IsOptional()
  @IsString()
  mensaje_terapeutico_ligero?: string;

  @IsOptional()
  @IsEnum(ExpresionBrisa)
  expresion_brisa?: ExpresionBrisa;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  accesorios_brisa?: string[];

  @IsOptional()
  @IsUUID()
  id_escenario?: string;

  aSemana(): Semana {
    return {
      unidad: this.id_unidad_temporal?.toLowerCase() ?? null,
      titulo: this.titulo_capitulo?.trim() || null,
      textoHistoria: this.texto_historia?.trim() || null,
      mensajeTerapeutico: this.mensaje_terapeutico_ligero?.trim() || null,
      etapa: this.id_etapa_brisa ?? null,
      expresion: this.expresion_brisa ?? null,
      accesorios: (this.accesorios_brisa ?? []).map((id) => id.toLowerCase()),
      escenario: this.id_escenario?.toLowerCase() ?? null,
    };
  }
}
