import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  Validate,
  type ValidationArguments,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { entero } from './permisos-individuales/listar-permisos-individuales.dto-request';

/** Mismo formato que el CHECK de `diario.catalogo_estado_emocional.codigo_estado`. */
export const CODIGO_ESTADO = /^[A-Z][A-Z0-9_]{1,39}$/u;

/** `YYYY-MM-DD` que existe en el calendario (sin años 0000 ni 2026-02-30). */
export function esFechaValida(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(valor)) {
    return false;
  }
  const [anio, mes, dia] = valor.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    anio >= 1 &&
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

@ValidatorConstraint({ name: 'fechaValida' })
class FechaValida implements ValidatorConstraintInterface {
  validate(valor: unknown): boolean {
    return esFechaValida(valor);
  }
}

/** `fecha_inicio` no puede ser posterior a `fecha_fin` (solo si llegan ambas). */
@ValidatorConstraint({ name: 'rangoFechas' })
class RangoFechas implements ValidatorConstraintInterface {
  validate(fin: unknown, { object }: ValidationArguments): boolean {
    const { fecha_inicio: inicio } = object as { fecha_inicio?: unknown };
    return !esFechaValida(inicio) || !esFechaValida(fin) || inicio <= fin;
  }
}

/** Query de `GET /admin/participantes/:codigo_participante/diario` (RF-48). */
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

  /** Día de Colombia, incluido. */
  @IsOptional()
  @Validate(FechaValida)
  fecha_inicio?: string;

  /** Día de Colombia, incluido. */
  @IsOptional()
  @Validate(FechaValida)
  @Validate(RangoFechas)
  fecha_fin?: string;

  /** Su existencia en el catálogo se comprueba antes de auditar y leer. */
  @IsOptional()
  @IsString()
  @Matches(CODIGO_ESTADO)
  codigo_estado?: string;
}
