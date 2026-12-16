import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  INDICADORES_HISTORICO,
  type IndicadorHistorico,
} from '../../../domain/historico/historico-indicador';

export class ConsultarHistoricoDtoRequest {
  /** El mensaje es el `codigo` que el filtro del endpoint devuelve. */
  @IsIn(INDICADORES_HISTORICO, { message: 'INDICADOR_NO_VALIDO' })
  indicador!: IndicadorHistorico;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(52)
  ultimas?: number;
}
