-- Migración: chat_un_borrador_por_unidad
-- Descripción: cada unidad temporal tiene a lo sumo un flujo PUBLICADO (ya
-- existía uq_flujo_publicado_unidad) y, desde aquí, a lo sumo un BORRADOR.
-- Los ARCHIVADO no tienen límite: son el historial de versiones. Además, el
-- número de versión no se repite dentro de una unidad.
-- Los flujos sin unidad (SOS, personalizados y grupales anteriores) no
-- cambian.

-- Si hay datos que incumplen la regla, se detiene con un mensaje claro en vez
-- de borrar o archivar nada: se corrigen a mano (archivar los borradores que
-- sobran) y se vuelve a aplicar.
DO $$
DECLARE
  repetidas text;
BEGIN
  SELECT string_agg(id_unidad_temporal::text, ', ')
  INTO repetidas
  FROM (
    SELECT id_unidad_temporal
    FROM chat.flujo_conversacion
    WHERE estado = 'BORRADOR'::chat.estado_flujo_enum
      AND id_unidad_temporal IS NOT NULL
    GROUP BY id_unidad_temporal
    HAVING count(*) > 1
  ) t;
  IF repetidas IS NOT NULL THEN
    RAISE EXCEPTION 'Unidades temporales con más de un borrador: %. Archiva los que sobran antes de aplicar esta migración.', repetidas;
  END IF;

  SELECT string_agg(id_unidad_temporal::text || ' v' || version, ', ')
  INTO repetidas
  FROM (
    SELECT id_unidad_temporal, version
    FROM chat.flujo_conversacion
    WHERE id_unidad_temporal IS NOT NULL
    GROUP BY id_unidad_temporal, version
    HAVING count(*) > 1
  ) t;
  IF repetidas IS NOT NULL THEN
    RAISE EXCEPTION 'Versiones repetidas dentro de una unidad temporal: %.', repetidas;
  END IF;
END
$$;

CREATE UNIQUE INDEX uq_flujo_borrador_unidad
  ON chat.flujo_conversacion (id_unidad_temporal)
  WHERE estado = 'BORRADOR'::chat.estado_flujo_enum
    AND id_unidad_temporal IS NOT NULL;

CREATE UNIQUE INDEX uq_flujo_version_unidad
  ON chat.flujo_conversacion (id_unidad_temporal, version)
  WHERE id_unidad_temporal IS NOT NULL;
