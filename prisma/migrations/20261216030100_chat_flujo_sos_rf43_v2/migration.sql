BEGIN;

-- El contenido TCC sigue siendo provisional hasta la validación de psicología.
DO $$
DECLARE
    v_admin uuid;
    v_tipo uuid;
    v_flujo uuid := gen_random_uuid();
    v_pregunta uuid := gen_random_uuid();
    v_inicio_tcc uuid := gen_random_uuid();
    v_regla uuid := gen_random_uuid();
    v_version integer;
BEGIN
    SELECT id_usuario INTO v_admin FROM usuario.usuarios
    WHERE rol = 'ADMINISTRATIVO' AND estado_cuenta = 'ACTIVA'
    ORDER BY fecha_registro, id_usuario LIMIT 1;
    SELECT id_tipo_nodo INTO v_tipo FROM chat.tipo_nodo WHERE nombre = 'MENSAJE';
    IF v_admin IS NULL OR v_tipo IS NULL THEN
        RAISE NOTICE 'RF-43: se omite el seed SOS v2 (falta un usuario ADMINISTRATIVO o el tipo MENSAJE).';
        RETURN;
    END IF;

    IF EXISTS (
        SELECT 1 FROM chat.flujo_conversacion f
        JOIN chat.nodos n USING (id_flujo)
        JOIN chat.reglas_nodos t ON t.id_nodo_origen = n.id_nodo
        JOIN chat.reglas_validaciones r USING (id_regla_validacion)
        WHERE f.modalidad = 'SOS' AND f.estado = 'PUBLICADO' AND n.es_nodo_inicial
          AND n.contenido -> 'entrada' @> '{"tipo":"ESCALA","min":0,"max":10,"paso":1,"obligatorio":false}'::jsonb
          AND n.contenido -> 'variable' ->> 'codigo' = 'NIVEL_CRAVING'
          AND r.operador_condicion = 'SIEMPRE' AND NOT r.obligatorio
    ) THEN
        RETURN;
    END IF;

    SELECT GREATEST(COALESCE(MAX(version), 1) + 1, 2) INTO v_version
    FROM chat.flujo_conversacion WHERE modalidad = 'SOS';
    INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, estado, version, creado_por)
    VALUES (v_flujo, 'Protocolo SOS · craving', 'SOS', 'BORRADOR', v_version, v_admin);

    INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, es_nodo_inicial, es_nodo_final, orden, creado_por)
    VALUES
        (v_pregunta, v_flujo, v_tipo, '{
            "bloques":[{"orden":1,"tipo":"TEXTO","texto":"Del 0 al 10, ¿qué tan fuerte es tu deseo de vapear ahora?"}],
            "entrada":{"tipo":"ESCALA","min":0,"max":10,"paso":1,"obligatorio":false},
            "variable":{"codigo":"NIVEL_CRAVING"}
        }'::jsonb, true, false, 1, v_admin),
        (v_inicio_tcc, v_flujo, v_tipo, '{"bloques":[{"orden":1,"tipo":"TEXTO","texto":"Estoy aquí contigo. Las ganas de vapear suben como una ola y también bajan. Vamos a atravesarla juntos en menos de un minuto."}]}'::jsonb,
         false, false, 2, v_admin),
        (gen_random_uuid(), v_flujo, v_tipo, '{"bloques":[{"orden":1,"tipo":"INSTRUCCION","texto":"Inhala por la nariz contando hasta 4, sostén el aire contando hasta 4 y exhala lentamente por la boca contando hasta 6. Repítelo tres veces."}]}'::jsonb,
         false, false, 3, v_admin),
        (gen_random_uuid(), v_flujo, v_tipo, '{"bloques":[{"orden":1,"tipo":"TEXTO","texto":"Observa en qué parte de tu cuerpo sientes las ganas. No tienes que hacer nada con ellas: solo nótalas, como una ola que llega y se va."}]}'::jsonb,
         false, false, 4, v_admin),
        (gen_random_uuid(), v_flujo, v_tipo, '{"bloques":[{"orden":1,"tipo":"TEXTO","texto":"Recuerda por qué decidiste dejar de vapear. Este deseo es pasajero y cada vez que lo dejas pasar se hace más débil."}]}'::jsonb,
         false, false, 5, v_admin),
        (gen_random_uuid(), v_flujo, v_tipo, '{"bloques":[{"orden":1,"tipo":"TEXTO","texto":"Lo lograste. Si las ganas continúan o sientes que estás en crisis, tienes líneas de ayuda disponibles."}]}'::jsonb,
         false, true, 6, v_admin);

    INSERT INTO chat.reglas_validaciones (id_regla_validacion, tipo_dato, obligatorio, mensaje_error, operador_condicion, valor_esperado)
    VALUES (v_regla, 'NUMERICO', false, 'Selecciona un valor de 0 a 10 o elige Prefiero no responder.', 'SIEMPRE', '{}'::jsonb);
    INSERT INTO chat.reglas_nodos (id_flujo, id_nodo_origen, id_nodo_destino, orden_evaluacion, id_regla_validacion)
    VALUES (v_flujo, v_pregunta, v_inicio_tcc, 1, v_regla);

    UPDATE chat.flujo_conversacion SET estado = 'PUBLICADO' WHERE id_flujo = v_flujo;
END;
$$;

COMMIT;
