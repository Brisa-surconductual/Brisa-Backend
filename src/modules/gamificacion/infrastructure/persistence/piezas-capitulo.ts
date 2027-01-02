import type { Prisma } from '@prisma/client';
import { ReglaGamificacionException } from '../../domain/exceptions/regla-gamificacion.exception';
import type { Semana } from '../../domain/policies/contenido-capitulo.policy';

export function piezaNoDisponible(): never {
  throw new ReglaGamificacionException(
    'PIEZA_NO_PUBLICADA',
    'Solo se pueden elegir escenarios y accesorios publicados.',
  );
}

/** La petición trae recursos. El contenido fija las versiones que se eligieron. */
export async function versionesElegidas(
  tx: Prisma.TransactionClient,
  semana: Semana,
) {
  const ids = [...semana.accesorios];
  if (semana.escenario) ids.push(semana.escenario);
  const piezas = await tx.recurso.findMany({
    where: {
      id_recurso: { in: ids },
      estado: 'PUBLICADO',
      id_version_publicada: { not: null },
    },
    select: { id_recurso: true, tipo: true, id_version_publicada: true },
    orderBy: { orden: 'asc' },
  });
  const accesorios = piezas.filter(
    (p) => p.tipo === 'ACCESORIO' && semana.accesorios.includes(p.id_recurso),
  );
  const escenario = piezas.find(
    (p) => p.tipo === 'ESCENARIO' && p.id_recurso === semana.escenario,
  );
  if (
    accesorios.length !== semana.accesorios.length ||
    (semana.escenario && !escenario)
  )
    piezaNoDisponible();
  return {
    accesorios: accesorios.map((p) => p.id_version_publicada!),
    id_version_escenario: escenario?.id_version_publicada ?? null,
  };
}

export async function recursosDeVersiones(
  tx: Prisma.TransactionClient,
  accesorios: string[],
  escenario: string | null,
  publicar = false,
) {
  const ids = escenario ? [...accesorios, escenario] : accesorios;
  const versiones = await tx.$queryRaw<
    {
      id_version: string;
      id_recurso: string;
      fecha_publicacion: Date | null;
      tipo: string;
      estado: string;
    }[]
  >`
    SELECT v.id_version, v.id_recurso, v.fecha_publicacion, r.tipo::text, r.estado::text
    FROM gamificacion.recurso_version v JOIN gamificacion.recurso r USING (id_recurso)
    WHERE v.id_version = ANY(${ids}::uuid[])`;
  function obtener(id: string, tipo: 'ACCESORIO' | 'ESCENARIO') {
    const v = versiones.find((p) => p.id_version === id);
    if (
      !v ||
      v.tipo !== tipo ||
      (publicar && (!v.fecha_publicacion || v.estado !== 'PUBLICADO'))
    )
      piezaNoDisponible();
    return v.id_recurso;
  }
  return {
    accesorios: accesorios.map((id) => obtener(id, 'ACCESORIO')),
    escenario: escenario ? obtener(escenario, 'ESCENARIO') : null,
  };
}
