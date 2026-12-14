import { isISO8601, isUUID } from 'class-validator';
import {
  CATEGORIAS_DATOS_DIARIO,
  type CategoriaDatosDiario,
} from '../../domain/results/datos-diario-seguimiento';
import type { CodigoDatosDiarioSeguimiento } from '../exceptions/datos-diario-seguimiento.exception';

/** Solicitud sin tipar: la del puerto o la que arma el adaptador HTTP. */
export interface EntradaSolicitudSeguimiento {
  id_usuario: unknown;
  periodo_inicio?: unknown;
  periodo_fin?: unknown;
  categorias_solicitadas?: unknown;
  unidad_temporal_referencia?: unknown;
  id_entrada?: unknown;
  /** Parámetros fuera del contrato (solo HTTP). */
  parametros_no_reconocidos?: readonly string[];
}

export interface ConsultaSeguimientoDiario {
  id_usuario: string;
  periodo_inicio: string | null;
  periodo_fin: string | null;
  categorias: CategoriaDatosDiario[];
  unidad_temporal_referencia: string | null;
  id_entrada: string | null;
}

/** Lo que se puede auditar aunque la solicitud sea inválida. */
export interface ResumenSolicitudSeguimiento {
  id_usuario: string | null;
  periodo: { periodo_inicio: string | null; periodo_fin: string | null };
  categorias_solicitadas: CategoriaDatosDiario[] | null;
}

export type ValidacionSolicitudSeguimiento = {
  resumen: ResumenSolicitudSeguimiento;
} & (
  | { consulta: ConsultaSeguimientoDiario; error?: undefined }
  | { consulta?: undefined; error: CodigoDatosDiarioSeguimiento }
);

const ausente = (valor: unknown) => valor === undefined || valor === null;

function fecha(valor: unknown): string | null {
  return typeof valor === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
    !valor.startsWith('0000') &&
    isISO8601(valor, { strict: true })
    ? valor
    : null;
}

function categorias(valor: unknown): CategoriaDatosDiario[] | null {
  if (!Array.isArray(valor) || valor.length === 0) return null;
  const pedidas = new Set<unknown>(
    valor.map((v: unknown) => (typeof v === 'string' ? v.trim() : v)),
  );
  if (
    [...pedidas].some(
      (v) => !CATEGORIAS_DATOS_DIARIO.includes(v as CategoriaDatosDiario),
    )
  ) {
    return null;
  }
  // Orden canónico, sin duplicados.
  return CATEGORIAS_DATOS_DIARIO.filter((c) => pedidas.has(c));
}

export function validarSolicitudSeguimiento(
  entrada: EntradaSolicitudSeguimiento,
): ValidacionSolicitudSeguimiento {
  const idUsuario =
    typeof entrada.id_usuario === 'string' && isUUID(entrada.id_usuario)
      ? entrada.id_usuario
      : null;
  const inicio = fecha(entrada.periodo_inicio);
  const fin = fecha(entrada.periodo_fin);
  const pedidas = ausente(entrada.categorias_solicitadas)
    ? [...CATEGORIAS_DATOS_DIARIO]
    : categorias(entrada.categorias_solicitadas);
  const unidad = entrada.unidad_temporal_referencia;
  const idUnidad = typeof unidad === 'string' && isUUID(unidad) ? unidad : null;

  const idEntrada =
    typeof entrada.id_entrada === 'string' && isUUID(entrada.id_entrada)
      ? entrada.id_entrada
      : null;

  const resumen: ResumenSolicitudSeguimiento = {
    id_usuario: idUsuario,
    periodo: { periodo_inicio: inicio, periodo_fin: fin },
    categorias_solicitadas: pedidas,
  };

  if (
    !idUsuario ||
    (entrada.parametros_no_reconocidos?.length ?? 0) > 0 ||
    (!ausente(entrada.periodo_inicio) && !inicio) ||
    (!ausente(entrada.periodo_fin) && !fin) ||
    !pedidas ||
    (!ausente(unidad) && !idUnidad) ||
    (!ausente(entrada.id_entrada) && !idEntrada)
  ) {
    return { resumen, error: 'DIARIO_CONSULTA_INVALIDA' };
  }
  if (inicio && fin && inicio > fin) {
    return { resumen, error: 'DIARIO_PERIODO_INVALIDO' };
  }
  return {
    resumen,
    consulta: {
      id_usuario: idUsuario,
      periodo_inicio: inicio,
      periodo_fin: fin,
      categorias: pedidas,
      unidad_temporal_referencia: idUnidad,
      id_entrada: idEntrada,
    },
  };
}
