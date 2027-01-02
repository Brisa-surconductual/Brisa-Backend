import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CondicionLogro } from '../../domain/enums/condicion-logro.enum';
import { EstadoLogro } from '../../domain/enums/estado-logro.enum';
import { FaseNarrativa } from '../../domain/enums/fase-narrativa.enum';
import {
  condicionInvalida,
  incompleto,
  type CambioLogro,
} from '../../domain/policies/catalogo-logros.policy';

export class FiltroLogrosDto {
  @IsOptional()
  @IsEnum(EstadoLogro)
  estado_logro?: EstadoLogro;
}

export class LogroDto extends FiltroLogrosDto {
  @ValidateIf((_, valor) => valor !== undefined)
  @IsString({ message: incompleto })
  @MaxLength(100)
  nombre_logro?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  descripcion_logro?: string | null;

  @IsOptional()
  @IsEnum(CondicionLogro, { message: condicionInvalida })
  condicion_desbloqueo?: CondicionLogro | null;

  @IsOptional()
  @IsUUID()
  id_capitulo?: string | null;

  @IsOptional()
  @IsString()
  id_fase_narrativa?: FaseNarrativa | null;

  @IsOptional()
  @IsUUID()
  recurso_visual_logro?: string | null;

  aCambio(): CambioLogro {
    const cambio: CambioLogro = {};
    if (this.nombre_logro !== undefined)
      cambio.nombre = this.nombre_logro.trim();
    if (this.descripcion_logro !== undefined)
      cambio.descripcion = this.descripcion_logro?.trim() || null;
    if (this.condicion_desbloqueo !== undefined)
      cambio.condicion = this.condicion_desbloqueo;
    if (this.id_capitulo !== undefined)
      cambio.idCapitulo = this.id_capitulo?.toLowerCase() ?? null;
    if (this.id_fase_narrativa !== undefined)
      cambio.fase = this.id_fase_narrativa;
    if (this.recurso_visual_logro !== undefined)
      cambio.recurso = this.recurso_visual_logro?.toLowerCase() ?? null;
    if (this.estado_logro !== undefined) cambio.estado = this.estado_logro;
    return cambio;
  }
}
