import type { Prisma } from '@prisma/client';
import type { EtapaBrisa } from '../../domain/enums/etapa-brisa.enum';
import { CapituloNoEncontradoException } from '../../domain/exceptions/estructura-narrativa.exceptions';
import {
  validarSecuencia,
  type PosicionSemana,
} from '../../domain/policies/contenido-capitulo.policy';

/** Incluye las dos versiones visibles para edición y la mayor etapa ya vivida. */
export async function comprobarSecuencia(
  tx: Prisma.TransactionClient,
  ids: string[],
  etapa?: EtapaBrisa | null,
) {
  if (!ids.length) return;
  const semanas = await tx.$queryRaw<PosicionSemana[]>`
    SELECT c.id_capitulo AS id, f.orden AS fase, c.orden_capitulo AS orden,
           m.id_cronograma AS cronograma, u.orden_unidad AS unidad, v.etapa, COALESCE(v.vivida, false) AS vivida
    FROM gamificacion.capitulo c
    JOIN gamificacion.fase f ON f.codigo = c.id_fase
    LEFT JOIN gamificacion.mapeo m ON m.id_capitulo = c.id_capitulo
      AND m.estado <> 'INACTIVO'
    LEFT JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal = m.id_unidad_temporal
    LEFT JOIN (
      SELECT id_capitulo, id_etapa AS etapa, false AS vivida
      FROM gamificacion.contenido_capitulo WHERE estado <> 'INACTIVO'
      UNION ALL
      SELECT id_capitulo, max(id_etapa), true
      FROM gamificacion.semana_vivida GROUP BY id_capitulo
    ) v ON v.id_capitulo = c.id_capitulo
    WHERE m.id_mapeo IS NOT NULL OR v.etapa IS NOT NULL OR c.id_capitulo = ANY(${ids}::uuid[])`;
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
