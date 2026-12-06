import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class RegistrarFeedbackDemoDtoRequest {
  @Transform(recortar)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  modulo!: string;

  @Transform(recortar)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  ruta!: string;

  @IsInt()
  @Min(1)
  @Max(10)
  satisfaccion!: number;

  // Además de la calificación se exige una acción o un comentario. Si llega
  // una acción, se valida aunque haya comentario.
  @Transform(recortar)
  @ValidateIf(
    (dto: RegistrarFeedbackDemoDtoRequest) => !dto.comentario || !!dto.accion,
  )
  @IsString()
  @IsNotEmpty({ message: 'Selecciona una acción o escribe un comentario.' })
  @MaxLength(120)
  accion?: string | null;

  @Transform(recortar)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comentario?: string | null;
}
