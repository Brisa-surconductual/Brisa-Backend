import type { Prisma } from '@prisma/client';
import type { PosicionCapitulo } from '../../domain/policies/mapeo-narrativo.policy';
import type { EtapaBrisa } from '../../domain/enums/etapa-brisa.enum';
import { CapituloNoEncontradoException } from '../../domain/exceptions/estructura-narrativa.exceptions';
import { validarSecuencia } from '../../domain/policies/contenido-capitulo.policy';

/** Las posiciones incluyen los borradores, las publicaciones y el avance ya alcanzado. */
export function leerPosiciones(tx: Prisma.TransactionClient, ids?: string[]) {
  return tx.$queryRaw<PosicionCapitulo[]>`
    SELECT c.id_capitulo AS id, f.codigo::text AS "codigoFase", f.orden AS fase, c.orden_capitulo AS orden,
           m.id_cronograma AS cronograma, u.orden_unidad AS unidad, v.etapa, v.estado AS "estadoContenido",
           COALESCE(v.vivida, false) AS vivida
    FROM gamificacion.capitulo c
    JOIN gamificacion.fase f ON f.codigo = c.id_fase
    LEFT JOIN gamificacion.mapeo m ON m.id_capitulo = c.id_capitulo AND m.estado <> 'INACTIVO'
    LEFT JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal = m.id_unidad_temporal
    LEFT JOIN (
      SELECT id_capitulo, id_etapa AS etapa, estado::text AS estado, false AS vivida
      FROM gamificacion.contenido_capitulo WHERE estado <> 'INACTIVO'
      UNION ALL
      SELECT id_capitulo, max(id_etapa), NULL, true
      FROM gamificacion.semana_vivida GROUP BY id_capitulo
      UNION ALL
      SELECT id_capitulo_activo, max(id_etapa), NULL, true
      FROM gamificacion.perfil_narrativo WHERE id_capitulo_activo IS NOT NULL GROUP BY id_capitulo_activo
    ) v ON v.id_capitulo = c.id_capitulo
    WHERE ${!ids} OR m.id_mapeo IS NOT NULL OR v.etapa IS NOT NULL OR c.id_capitulo = ANY(${ids ?? []}::uuid[])
    ORDER BY f.orden, c.orden_capitulo, v.estado DESC NULLS LAST`;
}

export async function comprobarSecuencia(
  tx: Prisma.TransactionClient,
  ids: string[],
  etapa?: EtapaBrisa | null,
) {
  if (!ids.length) return;
  const semanas = await leerPosiciones(tx, ids);
  // Al reordenar se revisan tanto el borrador como la publicación vigente.
  for (const id of ids) {
    const actuales = semanas.filter((s) => s.id === id);
    if (!actuales.length) throw new CapituloNoEncontradoException();
    for (const actual of actuales) {
      validarSecuencia(
        { ...actual, etapa: etapa === undefined ? actual.etapa : etapa },
        semanas,
      );
      if (etapa !== undefined) break;
    }
  }
}
