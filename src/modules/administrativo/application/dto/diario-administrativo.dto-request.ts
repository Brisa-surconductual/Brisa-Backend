import { Transform } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { entero } from './permisos-individuales/listar-permisos-individuales.dto-request';

export class ConsultaDiarioAdministrativoDtoRequest {
  @Transform(entero)
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  offset = 0;

  @Transform(entero)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
