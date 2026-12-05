import { BadRequestException } from '@nestjs/common';
import {
  SugerenciaDiarioError,
  type OrigenEvaluacionDiario,
  type RespuestaSugerenciaDiario,
} from '../../domain/results/sugerencia-diario';

export function leerOrigen(
  body: Record<string, unknown> | undefined,
): OrigenEvaluacionDiario {
  const origen = body?.origen;
  if (
    origen === 'LOGIN' ||
    origen === 'REAPERTURA' ||
    origen === 'CHAT' ||
    origen === 'CRONOGRAMA'
  ) {
    return origen;
  }
  throw new BadRequestException({
    status: 400,
    codigo: 'DIARIO_CONSULTA_INVALIDA',
    mensaje: 'El origen de la evaluación no es válido.',
  });
}

export function leerRespuesta(
  body: Record<string, unknown> | undefined,
): RespuestaSugerenciaDiario {
  const estado = body?.estado;
  const palabras = body?.palabras_seleccionadas;
  if (estado === 'IGNORADA' && palabras === undefined) {
    return { estado, palabras: null };
  }
  if (
    estado === 'ACEPTADA' &&
    Array.isArray(palabras) &&
    palabras.every(
      (palabra: unknown): palabra is string =>
        typeof palabra === 'string' &&
        palabra.trim().length > 0 &&
        !palabra.includes('\0'),
    )
  ) {
    return { estado, palabras };
  }
  throw new SugerenciaDiarioError('DIARIO_SUGERENCIA_INVALIDA');
}
