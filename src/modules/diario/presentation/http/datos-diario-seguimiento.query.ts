import type { EntradaSolicitudSeguimiento } from '../../application/validators/solicitud-seguimiento';

const CAMPOS = new Set([
  'periodo_inicio',
  'periodo_fin',
  'categorias_solicitadas',
  'unidad_temporal_referencia',
]);

/**
 * Traduce la query a la solicitud de RF-51 sin validarla: el caso de uso valida
 * y audita. `categorias_solicitadas` admite comas o el parámetro repetido.
 */
export function leerSolicitudSeguimiento(
  idUsuario: string,
  query: Record<string, unknown>,
): EntradaSolicitudSeguimiento {
  const categorias = query.categorias_solicitadas;
  return {
    id_usuario: idUsuario,
    periodo_inicio: query.periodo_inicio,
    periodo_fin: query.periodo_fin,
    unidad_temporal_referencia: query.unidad_temporal_referencia,
    categorias_solicitadas:
      categorias === undefined
        ? undefined
        : (Array.isArray(categorias) ? categorias : [categorias]).flatMap(
            (valor: unknown) =>
              typeof valor === 'string' ? valor.split(',') : [valor],
          ),
    parametros_no_reconocidos: Object.keys(query).filter(
      (campo) => !CAMPOS.has(campo),
    ),
  };
}
