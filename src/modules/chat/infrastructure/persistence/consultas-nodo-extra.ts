import { Prisma } from '@prisma/client';
import { FlujoConversacional } from '../../domain/entities/flujo/flujo-conversacional.entity';
import { NodoConversacional } from '../../domain/entities/flujo/nodo-conversacional.entity';

/**
 * RF-25 / RF-24: acceso con SQL parametrizado a las columnas de `chat.nodos`
 * que el cliente tipado aún no conoce (`es_nodo_final`, `id_contenido`,
 * `dia_unidad`) y a `chat.flujo_conversacion.id_unidad_temporal`.
 *
 * `schema.prisma` lo regenera el workflow `prisma-generate-schema` después del
 * merge. Cuando se regenere, estas consultas pueden pasar al cliente tipado.
 */
type Cliente = Pick<Prisma.TransactionClient, '$queryRaw' | '$executeRaw'>;

export interface ExtrasNodo {
  readonly esNodoFinal: boolean;
  readonly idContenido: string | null;
  readonly diaUnidad: number | null;
}

export const SIN_EXTRAS: ExtrasNodo = Object.freeze({
  esNodoFinal: false,
  idContenido: null,
  diaUnidad: null,
});

export async function extrasNodos(
  cliente: Cliente,
  idsNodos: string[],
): Promise<Map<string, ExtrasNodo>> {
  if (idsNodos.length === 0) return new Map();
  const filas = await cliente.$queryRaw<
    {
      id_nodo: string;
      es_nodo_final: boolean;
      id_contenido: string | null;
      dia_unidad: number | null;
    }[]
  >`
    SELECT id_nodo::text AS id_nodo, es_nodo_final, id_contenido::text AS id_contenido,
           dia_unidad
    FROM chat.nodos
    WHERE id_nodo = ANY(${idsNodos}::uuid[])`;
  return new Map(
    filas.map((fila) => [
      fila.id_nodo,
      {
        esNodoFinal: fila.es_nodo_final === true,
        idContenido: fila.id_contenido,
        diaUnidad: fila.dia_unidad ?? null,
      },
    ]),
  );
}

export async function guardarExtrasNodo(
  cliente: Cliente,
  nodo: Pick<
    NodoConversacional,
    'idNodo' | 'esNodoFinal' | 'idContenido' | 'diaUnidad'
  >,
): Promise<void> {
  await cliente.$executeRaw`
    UPDATE chat.nodos
    SET es_nodo_final = ${nodo.esNodoFinal},
        id_contenido = ${nodo.idContenido}::uuid,
        dia_unidad = ${nodo.diaUnidad}::int
    WHERE id_nodo = ${nodo.idNodo}::uuid`;
}

/**
 * RF-25 / RF-26 / RF-29: un nodo es terminal si es el nodo final del flujo.
 * En flujos legado (sin nodo final marcado) es terminal si no tiene salidas.
 */
export async function esNodoTerminal(
  cliente: Cliente,
  idNodo: string,
  idFlujo: string,
): Promise<boolean> {
  const [fila] = await cliente.$queryRaw<{ terminal: boolean }[]>`
    SELECT CASE
      WHEN EXISTS (
        SELECT 1 FROM chat.nodos f
        WHERE f.id_flujo = ${idFlujo}::uuid AND f.es_nodo_final = true
      ) THEN n.es_nodo_final
      ELSE NOT EXISTS (
        SELECT 1 FROM chat.reglas_nodos r
        WHERE r.id_nodo_origen = n.id_nodo AND r.id_flujo = ${idFlujo}::uuid
      )
    END AS terminal
    FROM chat.nodos n
    WHERE n.id_nodo = ${idNodo}::uuid`;
  return fila?.terminal === true;
}

/**
 * RF-25: siguiente nodo por día de la unidad y `orden` para el avance implícito de un nodo sin
 * respuesta. Misma regla que `siguienteNodoPorOrden` del dominio: solo en
 * flujos con nodo final y nunca desde el propio nodo final.
 */
export async function idSiguienteNodoPorOrden(
  cliente: Cliente,
  idNodo: string,
): Promise<string | null> {
  const [fila] = await cliente.$queryRaw<{ id_nodo: string }[]>`
    SELECT s.id_nodo::text AS id_nodo
    FROM chat.nodos n
    JOIN chat.nodos s
      ON s.id_flujo = n.id_flujo AND s.orden IS NOT NULL
      AND (COALESCE(s.dia_unidad, 0), s.orden) > (COALESCE(n.dia_unidad, 0), n.orden)
    WHERE n.id_nodo = ${idNodo}::uuid
      AND n.es_nodo_final = false
      AND EXISTS (
        SELECT 1 FROM chat.nodos f
        WHERE f.id_flujo = n.id_flujo AND f.es_nodo_final = true
      )
    ORDER BY COALESCE(s.dia_unidad, 0) ASC, s.orden ASC
    LIMIT 1`;
  return fila?.id_nodo ?? null;
}

/** Unidad temporal de cada flujo; los que no tienen unidad no aparecen. */
export async function unidadesDeFlujos(
  cliente: Cliente,
  idsFlujos: string[],
): Promise<Map<string, string>> {
  if (idsFlujos.length === 0) return new Map();
  const filas = await cliente.$queryRaw<
    { id_flujo: string; id_unidad_temporal: string }[]
  >`
    SELECT id_flujo::text AS id_flujo, id_unidad_temporal::text AS id_unidad_temporal
    FROM chat.flujo_conversacion
    WHERE id_flujo = ANY(${idsFlujos}::uuid[]) AND id_unidad_temporal IS NOT NULL`;
  return new Map(filas.map((fila) => [fila.id_flujo, fila.id_unidad_temporal]));
}

/** Flujos de una unidad temporal, en cualquier estado. */
export async function idsFlujosDeUnidad(
  cliente: Cliente,
  idUnidadTemporal: string,
): Promise<string[]> {
  const filas = await cliente.$queryRaw<{ id_flujo: string }[]>`
    SELECT id_flujo::text AS id_flujo
    FROM chat.flujo_conversacion
    WHERE id_unidad_temporal = ${idUnidadTemporal}::uuid`;
  return filas.map((fila) => fila.id_flujo);
}

/** La unidad se fija al crear el flujo y no cambia después. */
export async function guardarUnidadFlujo(
  cliente: Cliente,
  flujo: Pick<FlujoConversacional, 'idFlujo' | 'idUnidadTemporal'>,
): Promise<void> {
  if (flujo.idUnidadTemporal === null) return;
  await cliente.$executeRaw`
    UPDATE chat.flujo_conversacion
    SET id_unidad_temporal = ${flujo.idUnidadTemporal}::uuid
    WHERE id_flujo = ${flujo.idFlujo}::uuid`;
}
