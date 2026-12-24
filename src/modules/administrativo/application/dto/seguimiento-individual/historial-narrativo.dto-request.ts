import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { TipoEventoNarrativo } from '../../../../gamificacion/application/ports/consulta-bitacora-narrativa.port';

// Fecha y hora con zona: sin ella el día cambia según quién la interprete.
const INSTANTE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/u;

const entero = ({ value }: { value: unknown }) =>
  typeof value === 'string' && /^\d+$/u.test(value) ? Number(value) : value;

/** Query de `GET /admin/narrativa/brisa/historial` (RF-119). */
export class HistorialBrisaDtoRequest {
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(INSTANTE)
  desde?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(INSTANTE)
  hasta?: string;

  @Transform(entero)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  offset: number = 0;

  @Transform(entero)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}

/** Query de `GET /admin/participantes/:codigo/historial-narrativo`. */
export class HistorialNarrativoDtoRequest extends HistorialBrisaDtoRequest {
  @IsOptional()
  @IsEnum(TipoEventoNarrativo)
  tipo_evento?: TipoEventoNarrativo;
}
