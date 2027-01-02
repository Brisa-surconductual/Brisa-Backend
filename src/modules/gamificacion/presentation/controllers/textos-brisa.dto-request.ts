import { IsEnum, IsString, Matches } from 'class-validator';
import { CanalTexto } from '../../domain/enums/canal-texto.enum';
import { SituacionVoz } from '../../domain/enums/situacion-voz.enum';
import { TonoVoz } from '../../domain/enums/tono-voz.enum';

export class ContextoVozDto {
  @IsEnum(SituacionVoz)
  situacion_voz!: SituacionVoz;

  @IsEnum(CanalTexto)
  canal_texto!: CanalTexto;
}

export class TextoBrisaDto extends ContextoVozDto {
  @IsEnum(TonoVoz)
  tono!: TonoVoz;

  @IsString()
  @Matches(/\S/u)
  texto_brisa!: string;
}

export class RestaurarTextoDto {
  @IsString()
  @Matches(/^[1-9][0-9]{0,8}$/)
  version_recurso!: string;
}
