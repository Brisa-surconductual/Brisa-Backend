import { DatosDiarioSeguimientoNoDisponibleException } from '../../application/ports/fallos-persistencia-diario';
import {
  ArgumentsHost,
  Catch,
  type ExceptionFilter,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  DatosDiarioSeguimientoException,
  type CodigoDatosDiarioSeguimiento,
} from '../../application/exceptions/datos-diario-seguimiento.exception';

const STATUS: Record<CodigoDatosDiarioSeguimiento, number> = {
  DIARIO_PERIODO_INVALIDO: 400,
  DIARIO_CONSULTA_INVALIDA: 400,
  DIARIO_UNIDAD_TEMPORAL_INVALIDA: 400,
  MODULO_NO_AUTORIZADO: 403,
  DIARIO_USUARIO_NO_ENCONTRADO: 404,
  DIARIO_CONSENTIMIENTO_NO_VIGENTE: 403,
  DIARIO_SEGUIMIENTO_NO_DISPONIBLE: 503,
};

@Catch(
  DatosDiarioSeguimientoException,
  DatosDiarioSeguimientoNoDisponibleException,
)
export class DatosDiarioSeguimientoFilter implements ExceptionFilter<
  DatosDiarioSeguimientoException | DatosDiarioSeguimientoNoDisponibleException
> {
  private readonly logger = new Logger(DatosDiarioSeguimientoFilter.name);

  catch(
    error:
      | DatosDiarioSeguimientoException
      | DatosDiarioSeguimientoNoDisponibleException,
    host: ArgumentsHost,
  ): void {
    const status = STATUS[error.codigo];
    if (status >= 500) {
      // Solo la causa técnica: nunca datos del participante.
      const causa = error.cause instanceof Error ? error.cause : error;
      this.logger.error(
        'Fallo al exponer los datos del diario a Seguimiento.',
        causa.stack,
      );
    }
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ status, codigo: error.codigo, mensaje: error.mensaje });
  }
}
