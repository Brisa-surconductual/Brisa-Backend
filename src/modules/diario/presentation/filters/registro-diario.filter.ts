import { RegistroDiarioNoDisponibleException } from '../../application/ports/fallos-persistencia-diario';
import { ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import {
  RegistroDiarioException,
  type CodigoRegistroDiario,
} from '../../application/exceptions/registro-diario.exception';

const ERRORES: Record<
  CodigoRegistroDiario,
  { status: number; mensaje: string }
> = {
  DIARIO_TEXTO_FUERA_DE_LIMITE: {
    status: 400,
    mensaje: 'La entrada supera el máximo de palabras.',
  },
  DIARIO_ESTADO_EMOCIONAL_INVALIDO: {
    status: 400,
    mensaje: 'El estado emocional seleccionado no está disponible.',
  },
  DIARIO_DESEO_INVALIDO: {
    status: 400,
    mensaje:
      'Selecciona un nivel de deseo entre 1 y 5 o indica que no estás seguro.',
  },
  DIARIO_CONSENTIMIENTO_NO_VIGENTE: {
    status: 403,
    mensaje: 'Debe aceptar el consentimiento informado para usar el diario.',
  },
  DIARIO_SUGERENCIA_INVALIDA: {
    status: 409,
    mensaje: 'La sugerencia no existe, no fue aceptada o ya tiene una entrada.',
  },
  DIARIO_CATALOGO_NO_VIGENTE: {
    status: 503,
    mensaje: 'El catálogo de estados emocionales no está disponible.',
  },
  DIARIO_NO_DISPONIBLE: {
    status: 503,
    mensaje: 'El diario no está disponible temporalmente.',
  },
};

@Catch(RegistroDiarioException, RegistroDiarioNoDisponibleException)
export class RegistroDiarioFilter implements ExceptionFilter<
  RegistroDiarioException | RegistroDiarioNoDisponibleException
> {
  catch(
    error: RegistroDiarioException | RegistroDiarioNoDisponibleException,
    host: ArgumentsHost,
  ): void {
    const { status, mensaje } = ERRORES[error.codigo];
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({
        status,
        codigo: error.codigo,
        mensaje:
          error.detalle?.palabras === 0
            ? 'La entrada debe contener al menos una palabra.'
            : mensaje,
        ...(error.detalle && { detalle: error.detalle }),
      });
  }
}
