import {
  Allow,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class RegistroEntradaDiarioDtoRequest {
  @IsString()
  contenido_texto!: string;

  @IsString()
  codigo_estado!: string;

  // El caso de uso valida la escala y la exclusión mutua con el mismo código de error.
  @Allow()
  nivel_deseo_consumo?: unknown;

  @Allow()
  deseo_no_seguro?: unknown;

  @IsOptional()
  @IsUUID()
  id_sugerencia?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  conteo_cliente_palabras?: number | null;
}
