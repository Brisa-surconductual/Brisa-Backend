import type { ConsultaHistorialDiario } from '../../application/use-cases/listar-historial-diario.use-case';
import { ConsultaHistorialInvalidaError } from '../../domain/exceptions/consulta-historial-invalida.error';

function entero(valor: unknown, minimo: number, maximo: number): number | null {
  if (valor === undefined) return null;
  if (typeof valor !== 'string' || valor.length === 0 || /\D/.test(valor)) {
    throw new ConsultaHistorialInvalidaError();
  }
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || numero < minimo || numero > maximo) {
    throw new ConsultaHistorialInvalidaError();
  }
  return numero;
}

function fecha(valor: unknown): string | null {
  if (valor === undefined) return null;
  if (
    typeof valor !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(valor) ||
    valor.startsWith('0000')
  ) {
    throw new ConsultaHistorialInvalidaError();
  }
  const utc = new Date(valor);
  if (
    !Number.isFinite(utc.getTime()) ||
    utc.toISOString().slice(0, 10) !== valor
  ) {
    throw new ConsultaHistorialInvalidaError();
  }
  return valor;
}

export function leerConsultaHistorial(
  query: Record<string, unknown>,
): ConsultaHistorialDiario {
  const inicio = fecha(query.fecha_inicio);
  const fin = fecha(query.fecha_fin);
  const codigo = query.codigo_estado;
  if (
    (inicio !== null && fin !== null && inicio > fin) ||
    (codigo !== undefined &&
      (typeof codigo !== 'string' ||
        codigo.trim().length === 0 ||
        codigo.includes('\0')))
  ) {
    throw new ConsultaHistorialInvalidaError();
  }

  return {
    offset: entero(query.offset, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    limit: entero(query.limit, 1, 100),
    fecha_inicio: inicio,
    fecha_fin: fin,
    codigo_estado: codigo ?? null,
    nivel_deseo_consumo: entero(query.nivel_deseo_consumo, 1, 5),
  };
}
