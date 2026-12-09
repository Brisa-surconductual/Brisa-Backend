import { HistorialDiarioNoDisponibleException } from '../../application/ports/fallos-persistencia-diario';
import {
  ArgumentsHost,
  Catch,
  type ExceptionFilter,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  HistorialDiarioException,
  type CodigoHistorialDiario,
} from '../../application/exceptions/historial-diario.exception';

// Textos literales de RF-47, salvo donde el RF no define uno.
const ERRORES: Record<
  CodigoHistorialDiario,
  { status: number; mensaje: string }
> = {
  DIARIO_RANGO_FECHAS_INVALIDO: {
    status: 400,
    mensaje:
      'El rango de fechas es inválido. La fecha de inicio debe ser igual o anterior a la fecha de fin.',
  },
  DIARIO_FILTRO_INVALIDO: {
    status: 400,
    mensaje:
      'El valor del filtro seleccionado no es válido. Por favor, verifique las opciones disponibles.',
  },
  // El RF no tiene texto para una página mal formada.
  DIARIO_CONSULTA_INVALIDA: {
    status: 400,
    mensaje: 'Los parámetros de consulta no son válidos.',
  },
  DIARIO_ACCESO_NO_PERMITIDO: {
    status: 403,
    mensaje: 'No tiene permisos para acceder a las entradas de otro usuario.',
  },
  DIARIO_HISTORIAL_NO_DISPONIBLE: {
    status: 500,
    mensaje:
      'No fue posible cargar el historial del diario en este momento. Intente nuevamente más tarde.',
  },
};

@Catch(HistorialDiarioException, HistorialDiarioNoDisponibleException)
export class HistorialDiarioFilter implements ExceptionFilter<
  HistorialDiarioException | HistorialDiarioNoDisponibleException
> {
  private readonly logger = new Logger(HistorialDiarioFilter.name);

  catch(
    error: HistorialDiarioException | HistorialDiarioNoDisponibleException,
    host: ArgumentsHost,
  ): void {
    const { status, mensaje } = ERRORES[error.codigo];
    if (status >= 500) {
      // Solo la causa técnica: nunca datos de la consulta ni de las entradas.
      const causa = error.cause instanceof Error ? error.cause : error;
      this.logger.error(
        'Fallo al consultar el historial del Diario.',
        causa.stack,
      );
    }
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ status, codigo: error.codigo, mensaje });
  }
}
