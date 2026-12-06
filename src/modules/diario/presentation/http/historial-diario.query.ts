import {
  HistorialDiarioException,
  type CodigoHistorialDiario,
} from '../../application/exceptions/historial-diario.exception';
import type { ConsultaHistorialDiario } from '../../application/use-cases/listar-historial-diario.use-case';

function entero(
  valor: unknown,
  minimo: number,
  maximo: number,
  codigo: CodigoHistorialDiario,
): number | null {
  if (valor === undefined) return null;
  if (typeof valor !== 'string' || valor.length === 0 || /\D/.test(valor)) {
    throw new HistorialDiarioException(codigo);
  }
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || numero < minimo || numero > maximo) {
    throw new HistorialDiarioException(codigo);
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
    throw new HistorialDiarioException('DIARIO_FILTRO_INVALIDO');
  }
  const utc = new Date(valor);
  if (
    !Number.isFinite(utc.getTime()) ||
    utc.toISOString().slice(0, 10) !== valor
  ) {
    throw new HistorialDiarioException('DIARIO_FILTRO_INVALIDO');
  }
  return valor;
}

/**
 * RF-47: la página se pide con `pagina` (RF) u `offset` (contrato que ya
 * consume el frontend), nunca con ambos. El tamaño de página no lo elige el
 * usuario: `limit` se rechaza.
 */
export function leerConsultaHistorial(
  query: Record<string, unknown>,
): ConsultaHistorialDiario {
  if (
    query.limit !== undefined ||
    (query.pagina !== undefined && query.offset !== undefined)
  ) {
    throw new HistorialDiarioException('DIARIO_CONSULTA_INVALIDA');
  }
  const pagina = entero(
    query.pagina,
    1,
    Number.MAX_SAFE_INTEGER,
    'DIARIO_CONSULTA_INVALIDA',
  );
  const offset = entero(
    query.offset,
    0,
    Number.MAX_SAFE_INTEGER,
    'DIARIO_CONSULTA_INVALIDA',
  );

  const inicio = fecha(query.fecha_inicio);
  const fin = fecha(query.fecha_fin);
  const codigo = query.codigo_estado;
  if (
    codigo !== undefined &&
    (typeof codigo !== 'string' ||
      codigo.trim().length === 0 ||
      codigo.includes('\0'))
  ) {
    throw new HistorialDiarioException('DIARIO_FILTRO_INVALIDO');
  }
  const nivel = entero(
    query.nivel_deseo_consumo,
    1,
    5,
    'DIARIO_FILTRO_INVALIDO',
  );
  if (inicio !== null && fin !== null && inicio > fin) {
    throw new HistorialDiarioException('DIARIO_RANGO_FECHAS_INVALIDO');
  }

  return {
    pagina,
    offset,
    fecha_inicio: inicio,
    fecha_fin: fin,
    codigo_estado: codigo ?? null,
    nivel_deseo_consumo: nivel,
  };
}
