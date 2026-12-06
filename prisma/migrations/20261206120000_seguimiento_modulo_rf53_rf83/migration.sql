-- =============================================================================
-- BRISA · M-05 Seguimiento: esquema `seguimiento` (RF-53 a RF-83, v2)
--
-- Propósito
--   Da soporte de datos a M-05. La BD garantiza la integridad: tablas, enums,
--   CHECK, inmutabilidad, idempotencia, consolidación atómica (RF-53/54),
--   detección de alertas (RF-63/68), parámetros con control de concurrencia
--   (RF-79), trazabilidad (RF-80), bitácora (RF-82), cola de recálculo (RF-56)
--   y lecturas por lote (RF-71/73/76/77/78). Las fórmulas de RF-57..70 viven en
--   el dominio TS y se versionan con `reglas_calculo` (RF-80).
--
-- Dependencias
--   usuario.usuarios, chat.sesiones, chat.interacciones, chat.taxonomia_variables,
--   chat.{modalidad,tipo_dependencia,tipo_craving,estado_etiquetado}_enum,
--   diario.entradas, diario.catalogo_estado_emocional,
--   cronograma.unidades_temporales, cronograma.pausas_administrativas,
--   cronograma.fn_ubicacion_temporal_usuario (RF-22),
--   administrativo.tipo_alerta_enum (solo como tipo), administrativo.seudonimos_participante,
--   administrativo.alertas_gestion_admin y administrativo.cohorte_participantes
--   (solo lectura dentro de funciones; sin FK hacia administrativo).
--   Único objeto colgado de otro esquema: trg_entradas_seguimiento_anonimizar
--   sobre diario.entradas (propaga la anonimización de RF-52 a la copia).
--
-- Códigos de error (SQLSTATE)
--   SG400 valor inválido · SG403 registro inmutable o rol no autorizado
--   SG404 no existe · SG409 conflicto (concurrencia o ejecución en curso)
--   SG422 transición de estado inválida
--
-- schema.prisma no se edita: se regenera en CI ("seguimiento" se agrega a la
-- lista de esquemas de prisma-generate-schema.yml y prisma-pr-check.yml).
-- =============================================================================
BEGIN;

CREATE SCHEMA seguimiento;
COMMENT ON SCHEMA seguimiento IS 'M-05 Seguimiento. RF-53..83';

-- -----------------------------------------------------------------------------
-- 1. Enums
-- -----------------------------------------------------------------------------
CREATE TYPE seguimiento.origen_consolidacion_enum AS ENUM ('CIERRE_SESION', 'SOS', 'ABANDONO');
CREATE TYPE seguimiento.tipo_sesion_enum AS ENUM ('REGULAR', 'SOS');
CREATE TYPE seguimiento.estado_cierre_sesion_enum AS ENUM ('COMPLETADA', 'ABANDONADA');
CREATE TYPE seguimiento.estado_unidad_enum AS ENUM ('ASIGNADA', 'SIN_CRONOGRAMA', 'PROVISIONAL', 'PROGRAMA_COMPLETADO');
CREATE TYPE seguimiento.resultado_consolidacion_enum AS ENUM ('EXITOSA', 'SIN_CAMBIOS', 'OMITIDA', 'FALLIDA');
CREATE TYPE seguimiento.fuente_evento_enum AS ENUM (
    'NUEVA_SESION_CHAT', 'SOS_ACTIVADO', 'NUEVA_ENTRADA_DIARIO',
    'RECALCULO_PROGRAMADO', 'CIERRE_UNIDAD', 'DESCONOCIDA'
);
CREATE TYPE seguimiento.indicador_enum AS ENUM (
    'FRECUENCIA_CONSUMO', 'TENDENCIA_CONSUMO', 'RACHA', 'PATRONES_CRAVING',
    'DISTRIBUCION_EMOCIONAL', 'CRAVING_UNIDAD', 'EPISODIOS_CRAVING',
    'ASOCIACION_EMOCION_CRAVING', 'ADHERENCIA_SESIONES', 'USO_DIARIO',
    'ADHERENCIA_GLOBAL', 'INACTIVIDAD', 'PUNTAJE_PROGRESO', 'NIVEL_PROGRESO',
    'LOGROS', 'RETROALIMENTACION', 'VISTA_COHORTE'
);
CREATE TYPE seguimiento.estado_indicador_enum AS ENUM ('ACTUALIZADO', 'CALCULANDO', 'ERROR_CALCULO', 'DESACTUALIZADO');
CREATE TYPE seguimiento.estado_calculo_enum AS ENUM ('CALCULADA', 'NO_CALCULADA');
CREATE TYPE seguimiento.causa_no_calculada_enum AS ENUM (
    'DATOS_INSUFICIENTES', 'PERIODO_SIN_REFERENCIA', 'AUSENCIA_CRAVING_SIGNIFICATIVO',
    'SIN_CATEGORIAS_DEFINIDAS', 'SIN_SESIONES_PROGRAMADAS', 'SIN_UNIDAD_TEMPORAL',
    'INDICADORES_FUENTE_NO_DISPONIBLES', 'MODULO_DESACTIVADO', 'SIN_CAPITULO_ASIGNADO',
    'FUENTE_NO_DISPONIBLE', 'OPT_OUT', 'SIN_NOTIFICACIONES_ENTREGADAS'
);
CREATE TYPE seguimiento.tipo_reporte_frecuencia_enum AS ENUM ('EXPLICITO_POSITIVO', 'EXPLICITO_CERO');
CREATE TYPE seguimiento.tendencia_enum AS ENUM ('REDUCCION', 'ESTABLE', 'INCREMENTO', 'NO_CALCULADA');
CREATE TYPE seguimiento.origen_referencia_enum AS ENUM ('UNIDAD_ANTERIOR', 'LINEA_BASE');
CREATE TYPE seguimiento.tipo_valor_enum AS ENUM ('PROVISIONAL', 'DEFINITIVO');
CREATE TYPE seguimiento.estado_racha_enum AS ENUM ('ACTIVA', 'EN_PAUSA', 'SIN_RACHA');
CREATE TYPE seguimiento.causa_ruptura_racha_enum AS ENUM ('CONSUMO', 'AUSENCIA_PROLONGADA');
CREATE TYPE seguimiento.franja_horaria_enum AS ENUM ('MADRUGADA', 'MANANA', 'TARDE', 'NOCHE');
CREATE TYPE seguimiento.dia_semana_enum AS ENUM ('LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO');
CREATE TYPE seguimiento.periodo_agrupacion_enum AS ENUM ('DIARIO', 'SEMANAL', 'MENSUAL', 'POR_UNIDAD_CRONOGRAMA');
CREATE TYPE seguimiento.referencia_cumplimiento_enum AS ENUM ('OPTIMO', 'MINIMO');
CREATE TYPE seguimiento.origen_episodio_enum AS ENUM ('DIARIO', 'CHAT', 'SOS');
CREATE TYPE seguimiento.estado_senal_enum AS ENUM ('ACTIVA', 'RESUELTA');
-- CONSOLIDADO es un nombre provisional (pendiente de psicología, RF-70).
CREATE TYPE seguimiento.nivel_progreso_enum AS ENUM ('INICIAL', 'EN_AVANCE', 'AVANZADO', 'CONSOLIDADO', 'NO_CLASIFICABLE');
CREATE TYPE seguimiento.tipo_parametro_enum AS ENUM (
    'CRAVING_ELEVADO', 'INACTIVIDAD', 'AUSENCIA_RUPTURA_RACHA', 'NIVEL_CRAVING_SOS',
    'CLASIFICACION_PROGRESO', 'UMBRAL_TENDENCIA', 'RANGO_FRECUENCIA_DIARIA',
    'MINIMO_ENTRADAS_ANALISIS', 'PESOS_ADHERENCIA', 'PESOS_PROGRESO',
    'PUNTAJE_EMOCIONAL', 'REFERENCIA_CUMPLIMIENTO_DIARIO', 'HORAS_ABANDONO_SESION'
);
CREATE TYPE seguimiento.estado_recalculo_enum AS ENUM ('EXITOSO', 'PARCIAL', 'FALLIDO');
CREATE TYPE seguimiento.estado_trabajo_enum AS ENUM ('PENDIENTE', 'EN_PROCESO', 'COMPLETADO', 'ERROR_REINTENTO');
CREATE TYPE seguimiento.estado_ejecucion_enum AS ENUM ('EN_CURSO', 'COMPLETADA', 'FALLIDA');
CREATE TYPE seguimiento.tipo_proceso_enum AS ENUM (
    'CONSOLIDACION_CHAT', 'CONSOLIDACION_DIARIO', 'RECALCULO', 'DETECCION_ALERTA',
    'PROCESO_PROGRAMADO', 'VERIFICACION_REPRODUCIBILIDAD'
);

-- -----------------------------------------------------------------------------
-- 2. Funciones utilitarias
-- -----------------------------------------------------------------------------
-- Día, franja y día de la semana en UTC-5 (RF-55, RF-60). IMMUTABLE para poder
-- usarse en columnas generadas, igual que diario.entradas.fecha_local.
CREATE FUNCTION seguimiento.fn_dia_local(p_ts timestamptz) RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT SET search_path = pg_catalog AS $$
    SELECT (p_ts AT TIME ZONE 'America/Bogota')::date
$$;

CREATE FUNCTION seguimiento.fn_franja_horaria(p_ts timestamptz) RETURNS seguimiento.franja_horaria_enum
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT SET search_path = pg_catalog AS $$
    SELECT CASE
        WHEN h < 6 THEN 'MADRUGADA'
        WHEN h < 12 THEN 'MANANA'
        WHEN h < 18 THEN 'TARDE'
        ELSE 'NOCHE'
    END::seguimiento.franja_horaria_enum
    FROM (SELECT extract(hour FROM (p_ts AT TIME ZONE 'America/Bogota'))::int AS h) x
$$;

CREATE FUNCTION seguimiento.fn_dia_semana(p_ts timestamptz) RETURNS seguimiento.dia_semana_enum
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT SET search_path = pg_catalog AS $$
    SELECT ((ARRAY['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'])
        [extract(isodow FROM (p_ts AT TIME ZONE 'America/Bogota'))::int])::seguimiento.dia_semana_enum
$$;

-- Craving del chat (0–10) a la escala del diario (1–5): 1 + x·4/10 (RF-53).
CREATE FUNCTION seguimiento.fn_normalizar_craving_chat(p_valor numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT SET search_path = pg_catalog AS $$
    SELECT round(1 + p_valor * 4 / 10, 2)
$$;

-- Rango de cada parámetro de RF-79. Devuelve false (nunca error) ante un valor mal formado.
CREATE FUNCTION seguimiento.fn_validar_valor_parametro(
    p_tipo seguimiento.tipo_parametro_enum, p_valor jsonb
) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog AS $$
DECLARE
    v_num numeric;
    v_claves text[];
    v_suma numeric := 0;
    v_item jsonb;
    v_esperado text[] := ARRAY['INICIAL', 'EN_AVANCE', 'AVANZADO', 'CONSOLIDADO'];
    v_prev_max numeric := 0;
    i int := 0;
BEGIN
    IF p_tipo IS NULL OR p_valor IS NULL THEN
        RETURN false;
    END IF;

    IF p_tipo IN ('CRAVING_ELEVADO', 'INACTIVIDAD', 'AUSENCIA_RUPTURA_RACHA', 'NIVEL_CRAVING_SOS',
                  'UMBRAL_TENDENCIA', 'RANGO_FRECUENCIA_DIARIA', 'MINIMO_ENTRADAS_ANALISIS',
                  'HORAS_ABANDONO_SESION') THEN
        IF jsonb_typeof(p_valor) <> 'number' THEN
            RETURN false;
        END IF;
        v_num := (p_valor #>> '{}')::numeric;
        RETURN CASE p_tipo
            WHEN 'CRAVING_ELEVADO' THEN v_num BETWEEN 1 AND 4
            WHEN 'NIVEL_CRAVING_SOS' THEN v_num BETWEEN 1 AND 5
            WHEN 'UMBRAL_TENDENCIA' THEN v_num BETWEEN 1 AND 100
            WHEN 'INACTIVIDAD' THEN v_num = trunc(v_num) AND v_num BETWEEN 1 AND 60
            WHEN 'AUSENCIA_RUPTURA_RACHA' THEN v_num = trunc(v_num) AND v_num BETWEEN 2 AND 7
            WHEN 'RANGO_FRECUENCIA_DIARIA' THEN v_num = trunc(v_num) AND v_num BETWEEN 1 AND 200
            WHEN 'MINIMO_ENTRADAS_ANALISIS' THEN v_num = trunc(v_num) AND v_num BETWEEN 1 AND 100
            WHEN 'HORAS_ABANDONO_SESION' THEN v_num = trunc(v_num) AND v_num BETWEEN 1 AND 168
        END;
    END IF;

    IF p_tipo = 'REFERENCIA_CUMPLIMIENTO_DIARIO' THEN
        RETURN jsonb_typeof(p_valor) = 'string' AND (p_valor #>> '{}') IN ('OPTIMO', 'MINIMO');
    END IF;

    IF p_tipo IN ('PESOS_ADHERENCIA', 'PESOS_PROGRESO') THEN
        IF jsonb_typeof(p_valor) <> 'object' THEN
            RETURN false;
        END IF;
        SELECT array_agg(k ORDER BY k) INTO v_claves FROM jsonb_object_keys(p_valor) k;
        IF v_claves IS DISTINCT FROM (CASE p_tipo
                WHEN 'PESOS_ADHERENCIA' THEN ARRAY['chat', 'diario', 'gamificacion', 'notificaciones']
                ELSE ARRAY['adherencia', 'consumo', 'emocional'] END) THEN
            RETURN false;
        END IF;
        FOR v_item IN SELECT value FROM jsonb_each(p_valor) LOOP
            IF jsonb_typeof(v_item) <> 'number' OR (v_item #>> '{}')::numeric <= 0 THEN
                RETURN false;
            END IF;
            v_suma := v_suma + (v_item #>> '{}')::numeric;
        END LOOP;
        RETURN v_suma = 1;
    END IF;

    IF p_tipo = 'PUNTAJE_EMOCIONAL' THEN
        IF jsonb_typeof(p_valor) <> 'object' OR p_valor = '{}'::jsonb THEN
            RETURN false;
        END IF;
        RETURN NOT EXISTS (
            SELECT 1 FROM jsonb_each(p_valor) e
            WHERE e.key !~ '^[A-Z][A-Z0-9_]{1,39}$'
               OR jsonb_typeof(e.value) <> 'number'
               OR (e.value #>> '{}')::numeric NOT BETWEEN 0 AND 100
        );
    END IF;

    IF p_tipo = 'CLASIFICACION_PROGRESO' THEN
        -- Rangos contiguos [min, max) en orden; el último incluye 100.
        IF jsonb_typeof(p_valor) <> 'array' OR jsonb_array_length(p_valor) <> 4 THEN
            RETURN false;
        END IF;
        FOR v_item IN SELECT value FROM jsonb_array_elements(p_valor) WITH ORDINALITY AS t(value, n) ORDER BY n LOOP
            i := i + 1;
            IF jsonb_typeof(v_item) <> 'object'
               OR jsonb_typeof(v_item -> 'min') IS DISTINCT FROM 'number'
               OR jsonb_typeof(v_item -> 'max') IS DISTINCT FROM 'number'
               OR (v_item ->> 'nivel') IS DISTINCT FROM v_esperado[i]
               OR (v_item ->> 'min')::numeric <> v_prev_max
               OR (v_item ->> 'max')::numeric <= (v_item ->> 'min')::numeric THEN
                RETURN false;
            END IF;
            v_prev_max := (v_item ->> 'max')::numeric;
        END LOOP;
        RETURN v_prev_max = 100;
    END IF;

    RETURN false;
END;
$$;

CREATE FUNCTION seguimiento.fn_tocar_fecha_actualizacion() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    NEW.fecha_actualizacion := now();
    RETURN NEW;
END;
$$;

CREATE FUNCTION seguimiento.fn_bloquear_mutacion() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
        DETAIL = format('%s sobre %s.%s no permitido', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME);
END;
$$;

-- BEFORE DELETE. Argumentos en tríos (columna, tabla_padre, columna_padre): el
-- DELETE solo se permite si alguna de esas filas padre ya no existe, es decir,
-- cuando lo dispara un ON DELETE CASCADE (usuario, supresión del diario, chat).
-- SECURITY DEFINER: el rol que borra al padre puede no leer las otras tablas.
CREATE FUNCTION seguimiento.fn_bloquear_mutacion_salvo_cascada() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    i int := 0;
    v_valor text;
    v_existe boolean;
BEGIN
    WHILE i + 2 < TG_NARGS LOOP
        v_valor := to_jsonb(OLD) ->> TG_ARGV[i];
        IF v_valor IS NOT NULL THEN
            EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = $1::uuid)', TG_ARGV[i + 1], TG_ARGV[i + 2])
                INTO v_existe USING v_valor;
            IF NOT v_existe THEN
                RETURN OLD;
            END IF;
        END IF;
        i := i + 3;
    END LOOP;
    RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
        DETAIL = format('DELETE sobre %s.%s solo procede en cascada', TG_TABLE_SCHEMA, TG_TABLE_NAME);
END;
$$;

-- BEFORE UPDATE para copias consolidadas: solo el retroetiquetado de un registro
-- PROVISIONAL (RF-55) y, en el diario, la anonimización (RF-52) cambian la fila.
-- Las columnas generadas se excluyen: en un BEFORE trigger aún no están calculadas.
CREATE FUNCTION seguimiento.fn_solo_retroetiquetado() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_generadas text[] := ARRAY['valor_numerico', 'valor_normalizado', 'fecha_local', 'franja_horaria', 'dia_semana'];
    v_unidad text[] := ARRAY['id_unidad_temporal', 'estado_unidad', 'en_pausa'];
    v_anonimizacion text[] := ARRAY['id_usuario', 'anonimizada', 'fecha_anonimizacion'];
    v_old jsonb := to_jsonb(OLD) - v_generadas;
    v_new jsonb := to_jsonb(NEW) - v_generadas;
BEGIN
    IF v_new = v_old THEN
        RETURN NEW;
    END IF;
    IF (v_old ->> 'estado_unidad') = 'PROVISIONAL' AND (v_new - v_unidad) = (v_old - v_unidad) THEN
        RETURN NEW;
    END IF;
    IF TG_TABLE_NAME = 'entradas_diario'
       AND NOT (v_old ->> 'anonimizada')::boolean AND (v_new ->> 'anonimizada')::boolean
       AND (v_new - v_anonimizacion) = (v_old - v_anonimizacion) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
        DETAIL = format('UPDATE sobre %s.%s solo admite retroetiquetado o anonimización', TG_TABLE_SCHEMA, TG_TABLE_NAME);
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Configuración y trazabilidad (RF-79, RF-80, RF-56)
-- -----------------------------------------------------------------------------
CREATE TABLE seguimiento.parametros (
    tipo_parametro seguimiento.tipo_parametro_enum PRIMARY KEY,
    valor jsonb NOT NULL,
    unidad_medida varchar(40) NOT NULL,
    rf_origen varchar(40) NOT NULL,
    version integer NOT NULL DEFAULT 1,
    actualizado_por uuid,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_parametros_actualizado_por FOREIGN KEY (actualizado_por)
        REFERENCES usuario.usuarios (id_usuario) ON DELETE RESTRICT,
    CONSTRAINT ck_parametros_valor CHECK (seguimiento.fn_validar_valor_parametro(tipo_parametro, valor)),
    CONSTRAINT ck_parametros_version CHECK (version > 0)
);
COMMENT ON TABLE seguimiento.parametros IS 'RF-79: parámetros configurables de M-05. La columna version da el control de concurrencia.';

CREATE TABLE seguimiento.parametros_historial (
    id_historial bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo_parametro seguimiento.tipo_parametro_enum NOT NULL,
    valor_anterior jsonb NOT NULL,
    valor_nuevo jsonb NOT NULL,
    version integer NOT NULL,
    actualizado_por uuid NOT NULL,
    fecha_cambio timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_parametros_historial_tipo FOREIGN KEY (tipo_parametro)
        REFERENCES seguimiento.parametros (tipo_parametro) ON DELETE RESTRICT,
    CONSTRAINT fk_parametros_historial_actualizado_por FOREIGN KEY (actualizado_por)
        REFERENCES usuario.usuarios (id_usuario) ON DELETE RESTRICT
);
CREATE INDEX ix_parametros_historial_tipo ON seguimiento.parametros_historial (tipo_parametro, fecha_cambio DESC);
COMMENT ON TABLE seguimiento.parametros_historial IS 'RF-79: historial inmutable de cambios de parámetros (valor anterior, nuevo, administrador y fecha).';

CREATE TABLE seguimiento.catalogo_indicadores (
    indicador seguimiento.indicador_enum PRIMARY KEY,
    rf varchar(10) NOT NULL,
    nombre varchar(120) NOT NULL,
    CONSTRAINT uq_catalogo_indicadores_rf UNIQUE (rf),
    CONSTRAINT ck_catalogo_indicadores_rf CHECK (rf ~ '^RF-[0-9]{2}[A-Z]?$')
);
COMMENT ON TABLE seguimiento.catalogo_indicadores IS 'RF-56: catálogo de indicadores de M-05 y su RF.';

CREATE TABLE seguimiento.reglas_calculo (
    version_regla varchar(20) PRIMARY KEY,
    indicador seguimiento.indicador_enum NOT NULL,
    vigente boolean NOT NULL DEFAULT true,
    fecha_creacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_reglas_calculo_indicador FOREIGN KEY (indicador)
        REFERENCES seguimiento.catalogo_indicadores (indicador) ON DELETE RESTRICT,
    CONSTRAINT ck_reglas_calculo_version CHECK (version_regla ~ '^RF-[0-9]{2}[A-Z]?_v[0-9]+\.[0-9]+$')
);
CREATE UNIQUE INDEX uq_reglas_calculo_vigente ON seguimiento.reglas_calculo (indicador) WHERE vigente;
COMMENT ON TABLE seguimiento.reglas_calculo IS 'RF-80: versiones de las reglas de cálculo; una sola vigente por indicador. Solo cambia vigente.';

CREATE TABLE seguimiento.dependencias_recalculo (
    indicador seguimiento.indicador_enum NOT NULL,
    fuente_evento seguimiento.fuente_evento_enum NOT NULL,
    orden_ejecucion smallint NOT NULL,
    CONSTRAINT pk_dependencias_recalculo PRIMARY KEY (indicador, fuente_evento),
    CONSTRAINT fk_dependencias_recalculo_indicador FOREIGN KEY (indicador)
        REFERENCES seguimiento.catalogo_indicadores (indicador) ON DELETE RESTRICT,
    CONSTRAINT ck_dependencias_recalculo_fuente CHECK (fuente_evento <> 'DESCONOCIDA'),
    CONSTRAINT ck_dependencias_recalculo_orden CHECK (orden_ejecucion > 0)
);
COMMENT ON TABLE seguimiento.dependencias_recalculo IS 'RF-56: tabla de dependencias de recálculo (Anexo v2.1, 2026-12-01). Único artefacto que decide qué recalcular.';

-- -----------------------------------------------------------------------------
-- 4. Repositorio consolidado (RF-53, RF-54, RF-55)
-- -----------------------------------------------------------------------------
CREATE TABLE seguimiento.sesiones_chat (
    id_sesion uuid PRIMARY KEY,
    id_usuario uuid NOT NULL,
    tipo_sesion seguimiento.tipo_sesion_enum NOT NULL,
    estado_cierre seguimiento.estado_cierre_sesion_enum NOT NULL,
    origen seguimiento.origen_consolidacion_enum NOT NULL,
    modalidad chat.modalidad_enum NOT NULL,
    tipo_dependencia chat.tipo_dependencia_enum,
    tipo_craving chat.tipo_craving_enum,
    fecha_inicio timestamptz NOT NULL,
    fecha_fin timestamptz NOT NULL,
    total_variables integer NOT NULL DEFAULT 0,
    id_unidad_temporal uuid,
    estado_unidad seguimiento.estado_unidad_enum NOT NULL,
    en_pausa boolean NOT NULL DEFAULT false,
    fecha_creacion timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_sesiones_chat_sesion FOREIGN KEY (id_sesion)
        REFERENCES chat.sesiones (id_sesion) ON DELETE CASCADE,
    CONSTRAINT fk_sesiones_chat_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_sesiones_chat_unidad FOREIGN KEY (id_unidad_temporal)
        REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT ck_sesiones_chat_total CHECK (total_variables >= 0),
    CONSTRAINT ck_sesiones_chat_fechas CHECK (fecha_fin >= fecha_inicio),
    CONSTRAINT ck_sesiones_chat_unidad CHECK (
        (id_unidad_temporal IS NOT NULL) = (estado_unidad IN ('ASIGNADA', 'PROGRAMA_COMPLETADO'))
    ),
    CONSTRAINT ck_sesiones_chat_perfil CHECK (
        (modalidad = 'GRUPAL' AND tipo_dependencia IS NULL AND tipo_craving IS NULL)
        OR (modalidad = 'PERSONALIZADA' AND tipo_dependencia IS NOT NULL AND tipo_craving IS NOT NULL)
        OR (modalidad = 'SOS' AND tipo_dependencia IS NULL)
    ),
    CONSTRAINT ck_sesiones_chat_tipo CHECK (
        (tipo_sesion = 'SOS') = (modalidad = 'SOS') AND (tipo_sesion = 'SOS') = (origen = 'SOS')
    ),
    CONSTRAINT ck_sesiones_chat_origen CHECK ((origen = 'ABANDONO') = (estado_cierre = 'ABANDONADA'))
);
CREATE INDEX ix_sesiones_chat_usuario ON seguimiento.sesiones_chat (id_usuario, fecha_inicio);
CREATE INDEX ix_sesiones_chat_unidad ON seguimiento.sesiones_chat (id_unidad_temporal);
CREATE INDEX ix_sesiones_chat_provisional ON seguimiento.sesiones_chat (fecha_inicio) WHERE estado_unidad = 'PROVISIONAL';
COMMENT ON TABLE seguimiento.sesiones_chat IS 'RF-53: resumen consolidado de cada sesión del chat (regular o SOS).';

CREATE TABLE seguimiento.variables_sesion (
    id_interaccion uuid NOT NULL,
    indice_elemento smallint NOT NULL DEFAULT 0,
    id_sesion uuid NOT NULL,
    id_usuario uuid NOT NULL,
    codigo_variable varchar(60) NOT NULL,
    valor jsonb NOT NULL,
    valor_numerico numeric GENERATED ALWAYS AS (
        CASE WHEN jsonb_typeof(valor) = 'number' THEN (valor #>> '{}')::numeric END
    ) STORED,
    valor_normalizado numeric(3, 2) GENERATED ALWAYS AS (
        CASE WHEN codigo_variable = 'NIVEL_CRAVING' AND jsonb_typeof(valor) = 'number'
             THEN seguimiento.fn_normalizar_craving_chat((valor #>> '{}')::numeric) END
    ) STORED,
    fuera_de_rango boolean NOT NULL DEFAULT false,
    timestamp_interaccion timestamptz NOT NULL,
    fecha_creacion_origen timestamptz NOT NULL,
    fecha_dia_local date NOT NULL,
    fecha_corregida boolean NOT NULL DEFAULT false,
    estado_etiquetado chat.estado_etiquetado_enum NOT NULL,
    id_unidad_temporal uuid,
    estado_unidad seguimiento.estado_unidad_enum NOT NULL,
    en_pausa boolean NOT NULL DEFAULT false,
    fecha_creacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_variables_sesion PRIMARY KEY (id_interaccion, indice_elemento),
    CONSTRAINT fk_variables_sesion_interaccion FOREIGN KEY (id_interaccion)
        REFERENCES chat.interacciones (id_interaccion) ON DELETE CASCADE,
    CONSTRAINT fk_variables_sesion_sesion FOREIGN KEY (id_sesion)
        REFERENCES seguimiento.sesiones_chat (id_sesion) ON DELETE CASCADE,
    CONSTRAINT fk_variables_sesion_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_variables_sesion_codigo FOREIGN KEY (codigo_variable)
        REFERENCES chat.taxonomia_variables (codigo) ON DELETE RESTRICT,
    CONSTRAINT fk_variables_sesion_unidad FOREIGN KEY (id_unidad_temporal)
        REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT ck_variables_sesion_indice CHECK (indice_elemento >= 0),
    CONSTRAINT ck_variables_sesion_unidad CHECK (
        (id_unidad_temporal IS NOT NULL) = (estado_unidad IN ('ASIGNADA', 'PROGRAMA_COMPLETADO'))
    ),
    CONSTRAINT ck_variables_sesion_craving CHECK (
        codigo_variable <> 'NIVEL_CRAVING'
        OR (jsonb_typeof(valor) = 'number' AND (valor #>> '{}')::numeric BETWEEN 0 AND 10)
    ),
    CONSTRAINT ck_variables_sesion_frecuencia CHECK (
        codigo_variable <> 'FRECUENCIA_VAPEO'
        OR (jsonb_typeof(valor) = 'number' AND (valor #>> '{}')::numeric >= 0)
    ),
    CONSTRAINT ck_variables_sesion_fuera_rango CHECK (NOT fuera_de_rango OR codigo_variable = 'FRECUENCIA_VAPEO')
);
CREATE INDEX ix_variables_sesion_usuario_dia ON seguimiento.variables_sesion (id_usuario, fecha_dia_local);
CREATE INDEX ix_variables_sesion_usuario_codigo ON seguimiento.variables_sesion (id_usuario, codigo_variable, timestamp_interaccion);
CREATE INDEX ix_variables_sesion_unidad ON seguimiento.variables_sesion (id_unidad_temporal);
CREATE INDEX ix_variables_sesion_sesion ON seguimiento.variables_sesion (id_sesion);
COMMENT ON TABLE seguimiento.variables_sesion IS 'RF-53: variables etiquetadas consolidadas (una fila por elemento; una multiselección aporta varias). Inmutable salvo retroetiquetado.';

-- RF-53: el día local sale del dispositivo, salvo que difiera más de 24 h del servidor.
CREATE FUNCTION seguimiento.fn_variables_sesion_fecha_dia() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    NEW.fecha_corregida := abs(extract(epoch FROM (NEW.timestamp_interaccion - NEW.fecha_creacion_origen))) > 86400;
    NEW.fecha_dia_local := seguimiento.fn_dia_local(
        CASE WHEN NEW.fecha_corregida THEN NEW.fecha_creacion_origen ELSE NEW.timestamp_interaccion END
    );
    RETURN NEW;
END;
$$;

CREATE TABLE seguimiento.entradas_diario (
    id_entrada uuid PRIMARY KEY,
    id_usuario uuid,
    codigo_estado varchar NOT NULL,
    version_catalogo_estado integer NOT NULL,
    nivel_deseo_consumo smallint,
    deseo_no_seguro boolean NOT NULL DEFAULT false,
    fecha_hora_registro timestamptz NOT NULL,
    fecha_local date GENERATED ALWAYS AS (seguimiento.fn_dia_local(fecha_hora_registro)) STORED,
    franja_horaria seguimiento.franja_horaria_enum GENERATED ALWAYS AS (seguimiento.fn_franja_horaria(fecha_hora_registro)) STORED,
    dia_semana seguimiento.dia_semana_enum GENERATED ALWAYS AS (seguimiento.fn_dia_semana(fecha_hora_registro)) STORED,
    id_unidad_temporal uuid,
    estado_unidad seguimiento.estado_unidad_enum NOT NULL,
    en_pausa boolean NOT NULL DEFAULT false,
    anonimizada boolean NOT NULL DEFAULT false,
    fecha_anonimizacion timestamptz,
    fecha_consolidacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_entradas_diario_entrada FOREIGN KEY (id_entrada)
        REFERENCES diario.entradas (id_entrada) ON DELETE CASCADE,
    CONSTRAINT fk_entradas_diario_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_entradas_diario_estado FOREIGN KEY (version_catalogo_estado, codigo_estado)
        REFERENCES diario.catalogo_estado_emocional (version_catalogo, codigo_estado) ON DELETE RESTRICT,
    CONSTRAINT fk_entradas_diario_unidad FOREIGN KEY (id_unidad_temporal)
        REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT ck_entradas_diario_deseo CHECK (
        (deseo_no_seguro AND nivel_deseo_consumo IS NULL)
        OR (NOT deseo_no_seguro AND nivel_deseo_consumo BETWEEN 1 AND 5)
    ),
    CONSTRAINT ck_entradas_diario_anonimizacion CHECK (
        (NOT anonimizada AND id_usuario IS NOT NULL AND fecha_anonimizacion IS NULL)
        OR (anonimizada AND id_usuario IS NULL AND fecha_anonimizacion IS NOT NULL)
    ),
    CONSTRAINT ck_entradas_diario_unidad CHECK (
        (id_unidad_temporal IS NOT NULL) = (estado_unidad IN ('ASIGNADA', 'PROGRAMA_COMPLETADO'))
    )
);
CREATE INDEX ix_entradas_diario_usuario_dia ON seguimiento.entradas_diario (id_usuario, fecha_local);
CREATE INDEX ix_entradas_diario_unidad ON seguimiento.entradas_diario (id_unidad_temporal);
CREATE INDEX ix_entradas_diario_provisional ON seguimiento.entradas_diario (fecha_hora_registro) WHERE estado_unidad = 'PROVISIONAL';
COMMENT ON TABLE seguimiento.entradas_diario IS 'RF-54: copia estructurada de las entradas del diario. Sin texto libre: la privacidad es estructural (RF-52).';

-- RF-52/RF-54: la anonimización en el diario desvincula también la copia.
CREATE FUNCTION seguimiento.fn_propagar_anonimizacion_diario() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    UPDATE seguimiento.entradas_diario
       SET id_usuario = NULL, anonimizada = true,
           fecha_anonimizacion = COALESCE(NEW.fecha_anonimizacion, now())
     WHERE id_entrada = NEW.id_entrada AND NOT anonimizada;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_entradas_seguimiento_anonimizar
    AFTER UPDATE OF id_usuario ON diario.entradas
    FOR EACH ROW
    WHEN (NEW.anonimizada AND NOT OLD.anonimizada)
    EXECUTE FUNCTION seguimiento.fn_propagar_anonimizacion_diario();

-- -----------------------------------------------------------------------------
-- 5. Estado de indicadores y cola de recálculo (RF-56, RF-83)
-- -----------------------------------------------------------------------------
CREATE TABLE seguimiento.estado_indicadores (
    id_usuario uuid NOT NULL,
    indicador seguimiento.indicador_enum NOT NULL,
    estado seguimiento.estado_indicador_enum NOT NULL,
    fecha_ultimo_calculo_exitoso timestamptz,
    fecha_ultimo_intento timestamptz NOT NULL DEFAULT now(),
    ultimo_error varchar(1000),
    version_regla varchar(20),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_estado_indicadores PRIMARY KEY (id_usuario, indicador),
    CONSTRAINT fk_estado_indicadores_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_estado_indicadores_indicador FOREIGN KEY (indicador)
        REFERENCES seguimiento.catalogo_indicadores (indicador) ON DELETE RESTRICT,
    CONSTRAINT fk_estado_indicadores_regla FOREIGN KEY (version_regla)
        REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_estado_indicadores_exito CHECK (estado <> 'ACTUALIZADO' OR fecha_ultimo_calculo_exitoso IS NOT NULL),
    CONSTRAINT ck_estado_indicadores_error CHECK (estado <> 'ERROR_CALCULO' OR ultimo_error IS NOT NULL)
);
COMMENT ON TABLE seguimiento.estado_indicadores IS 'RF-56/RF-83: estado de cada indicador por usuario y fecha de su último cálculo exitoso.';

CREATE TABLE seguimiento.cola_recalculo (
    id_trabajo uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario uuid NOT NULL,
    fuentes seguimiento.fuente_evento_enum[] NOT NULL,
    ids_registro_origen uuid[] NOT NULL DEFAULT '{}',
    estado seguimiento.estado_trabajo_enum NOT NULL DEFAULT 'PENDIENTE',
    intentos integer NOT NULL DEFAULT 0,
    disponible_desde timestamptz NOT NULL DEFAULT now(),
    reclamado_en timestamptz,
    ultimo_error varchar(1000),
    fecha_creacion timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_cola_recalculo_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT ck_cola_recalculo_fuentes CHECK (cardinality(fuentes) > 0 AND NOT ('DESCONOCIDA' = ANY (fuentes))),
    CONSTRAINT ck_cola_recalculo_intentos CHECK (intentos >= 0),
    CONSTRAINT ck_cola_recalculo_reclamado CHECK (estado <> 'EN_PROCESO' OR reclamado_en IS NOT NULL)
);
-- Un solo trabajo en espera por usuario (desduplicación y fusión de eventos) y
-- uno solo en proceso (sin recálculos simultáneos del mismo usuario).
CREATE UNIQUE INDEX uq_cola_recalculo_en_espera ON seguimiento.cola_recalculo (id_usuario)
    WHERE estado IN ('PENDIENTE', 'ERROR_REINTENTO');
CREATE UNIQUE INDEX uq_cola_recalculo_en_proceso ON seguimiento.cola_recalculo (id_usuario)
    WHERE estado = 'EN_PROCESO';
CREATE INDEX ix_cola_recalculo_disponibles ON seguimiento.cola_recalculo (disponible_desde, id_trabajo)
    WHERE estado IN ('PENDIENTE', 'ERROR_REINTENTO');
COMMENT ON TABLE seguimiento.cola_recalculo IS 'RF-56: cola de recálculo con desduplicación por usuario y reintentos.';

-- -----------------------------------------------------------------------------
-- 6. Resultados de indicadores. Todas llevan trazabilidad (RF-80):
--    version_regla, parametros_usados, referencia_datos_fuente y timestamp_calculo.
-- -----------------------------------------------------------------------------
CREATE TABLE seguimiento.frecuencias_diarias (
    id_usuario uuid NOT NULL,
    fecha_dia_local date NOT NULL,
    valor integer NOT NULL,
    tipo_reporte seguimiento.tipo_reporte_frecuencia_enum NOT NULL,
    id_sesion_origen uuid NOT NULL,
    id_interaccion_origen uuid NOT NULL,
    multiples_reportes boolean NOT NULL DEFAULT false,
    id_unidad_temporal uuid,
    estado_unidad seguimiento.estado_unidad_enum NOT NULL,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_frecuencias_diarias PRIMARY KEY (id_usuario, fecha_dia_local),
    CONSTRAINT fk_frecuencias_diarias_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_frecuencias_diarias_sesion FOREIGN KEY (id_sesion_origen) REFERENCES seguimiento.sesiones_chat (id_sesion) ON DELETE CASCADE,
    CONSTRAINT fk_frecuencias_diarias_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_frecuencias_diarias_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_frecuencias_diarias_valor CHECK (valor >= 0 AND (tipo_reporte = 'EXPLICITO_CERO') = (valor = 0)),
    CONSTRAINT ck_frecuencias_diarias_unidad CHECK ((id_unidad_temporal IS NOT NULL) = (estado_unidad IN ('ASIGNADA', 'PROGRAMA_COMPLETADO'))),
    CONSTRAINT ck_frecuencias_diarias_trazabilidad CHECK (
        starts_with(version_regla, 'RF-57_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
CREATE INDEX ix_frecuencias_diarias_unidad ON seguimiento.frecuencias_diarias (id_usuario, id_unidad_temporal);
COMMENT ON TABLE seguimiento.frecuencias_diarias IS 'RF-57: frecuencia de vapeo reportada por día (UTC-5).';

CREATE TABLE seguimiento.frecuencias_unidad (
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    promedio numeric(6, 2),
    dias_con_reporte integer NOT NULL DEFAULT 0,
    dias_sin_reporte integer NOT NULL DEFAULT 0,
    registros_excluidos_por_rango integer NOT NULL DEFAULT 0,
    estado_calculo seguimiento.estado_calculo_enum NOT NULL,
    causa seguimiento.causa_no_calculada_enum,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_frecuencias_unidad PRIMARY KEY (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_frecuencias_unidad_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_frecuencias_unidad_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_frecuencias_unidad_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_frecuencias_unidad_conteos CHECK (dias_con_reporte >= 0 AND dias_sin_reporte >= 0 AND registros_excluidos_por_rango >= 0 AND (promedio IS NULL OR promedio >= 0)),
    CONSTRAINT ck_frecuencias_unidad_estado CHECK (
        (estado_calculo = 'CALCULADA') = (promedio IS NOT NULL) AND (estado_calculo = 'NO_CALCULADA') = (causa IS NOT NULL)
    ),
    CONSTRAINT ck_frecuencias_unidad_trazabilidad CHECK (
        starts_with(version_regla, 'RF-57_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.frecuencias_unidad IS 'RF-57: frecuencia semanal (promedio) por unidad temporal.';

CREATE TABLE seguimiento.tendencias_consumo (
    id_tendencia uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    tendencia seguimiento.tendencia_enum NOT NULL,
    variacion_porcentual numeric(7, 2),
    causa seguimiento.causa_no_calculada_enum,
    origen_referencia seguimiento.origen_referencia_enum,
    promedio_actual numeric(6, 2),
    promedio_referencia numeric(6, 2),
    tipo_valor seguimiento.tipo_valor_enum NOT NULL DEFAULT 'PROVISIONAL',
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_tendencias_consumo_unidad UNIQUE (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_tendencias_consumo_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_tendencias_consumo_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_tendencias_consumo_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_tendencias_consumo_causa CHECK ((tendencia = 'NO_CALCULADA') = (causa IS NOT NULL)),
    CONSTRAINT ck_tendencias_consumo_trazabilidad CHECK (
        starts_with(version_regla, 'RF-58_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.tendencias_consumo IS 'RF-58: tendencia de frecuencia por unidad; PROVISIONAL con eventos y DEFINITIVO al cierre (inmutable).';

CREATE TABLE seguimiento.rachas (
    id_usuario uuid PRIMARY KEY,
    racha_activa integer NOT NULL DEFAULT 0,
    estado_racha seguimiento.estado_racha_enum NOT NULL,
    maximo_historico_racha integer NOT NULL DEFAULT 0,
    fecha_ultimo_consumo date,
    fecha_ultima_ruptura date,
    causa_ultima_ruptura seguimiento.causa_ruptura_racha_enum,
    dias_ausencia_en_racha integer NOT NULL DEFAULT 0,
    ultimo_dia_evaluado date,
    id_registro_origen uuid,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_rachas_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_rachas_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_rachas_valores CHECK (racha_activa >= 0 AND dias_ausencia_en_racha >= 0 AND maximo_historico_racha >= racha_activa),
    CONSTRAINT ck_rachas_estado CHECK ((estado_racha = 'SIN_RACHA') = (racha_activa = 0)),
    CONSTRAINT ck_rachas_ruptura CHECK ((fecha_ultima_ruptura IS NULL) = (causa_ultima_ruptura IS NULL)),
    CONSTRAINT ck_rachas_trazabilidad CHECK (
        starts_with(version_regla, 'RF-59_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.rachas IS 'RF-59: racha activa de días sin vapeo; el máximo histórico nunca disminuye.';

CREATE TABLE seguimiento.senales_racha (
    id_senal uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario uuid NOT NULL,
    fecha_dia_ausencia date NOT NULL,
    racha_en_pausa integer NOT NULL,
    fecha_creacion timestamptz NOT NULL DEFAULT now(),
    consumida_en timestamptz,
    CONSTRAINT uq_senales_racha_dia UNIQUE (id_usuario, fecha_dia_ausencia),
    CONSTRAINT fk_senales_racha_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT ck_senales_racha_valor CHECK (racha_en_pausa > 0)
);
CREATE INDEX ix_senales_racha_pendientes ON seguimiento.senales_racha (fecha_creacion) WHERE consumida_en IS NULL;
COMMENT ON TABLE seguimiento.senales_racha IS 'RF-59: señal RACHA_EN_PAUSA para M-07 (RF-159). Inmutable salvo consumida_en.';

CREATE TABLE seguimiento.patrones_craving (
    id_usuario uuid PRIMARY KEY,
    patron_hora_pico seguimiento.franja_horaria_enum[],
    promedio_craving_hora_pico numeric(3, 2),
    patron_dia_pico seguimiento.dia_semana_enum[],
    promedio_craving_dia_pico numeric(3, 2),
    total_entradas_validas integer NOT NULL DEFAULT 0,
    total_entradas_excluidas integer NOT NULL DEFAULT 0,
    estado_calculo seguimiento.estado_calculo_enum NOT NULL,
    causa seguimiento.causa_no_calculada_enum,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_patrones_craving_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_patrones_craving_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_patrones_craving_promedios CHECK (
        (promedio_craving_hora_pico IS NULL OR promedio_craving_hora_pico BETWEEN 1 AND 5)
        AND (promedio_craving_dia_pico IS NULL OR promedio_craving_dia_pico BETWEEN 1 AND 5)
        AND total_entradas_validas >= 0 AND total_entradas_excluidas >= 0
    ),
    CONSTRAINT ck_patrones_craving_estado CHECK (
        (estado_calculo = 'CALCULADA') = (cardinality(patron_hora_pico) > 0 AND cardinality(patron_dia_pico) > 0
            AND promedio_craving_hora_pico IS NOT NULL AND promedio_craving_dia_pico IS NOT NULL)
        AND (estado_calculo = 'NO_CALCULADA') = (causa IS NOT NULL)
    ),
    CONSTRAINT ck_patrones_craving_trazabilidad CHECK (
        starts_with(version_regla, 'RF-60_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.patrones_craving IS 'RF-60: franjas y días con mayor promedio de craving (diario y chat normalizado).';

CREATE TABLE seguimiento.distribuciones_emocionales (
    id_distribucion uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario uuid NOT NULL,
    periodo_agrupacion seguimiento.periodo_agrupacion_enum NOT NULL,
    periodo_referencia varchar(40) NOT NULL,
    distribucion jsonb NOT NULL,
    estado_predominante text[],
    causa_predominante seguimiento.causa_no_calculada_enum,
    total_entradas integer NOT NULL DEFAULT 0,
    total_entradas_excluidas integer NOT NULL DEFAULT 0,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_distribuciones_emocionales_periodo UNIQUE (id_usuario, periodo_agrupacion, periodo_referencia),
    CONSTRAINT fk_distribuciones_emocionales_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_distribuciones_emocionales_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_distribuciones_emocionales_valores CHECK (
        jsonb_typeof(distribucion) = 'array' AND total_entradas >= 0 AND total_entradas_excluidas >= 0
        AND (cardinality(estado_predominante) > 0) = (causa_predominante IS NULL)
    ),
    CONSTRAINT ck_distribuciones_emocionales_trazabilidad CHECK (
        starts_with(version_regla, 'RF-61_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.distribuciones_emocionales IS 'RF-61: distribución de estados emocionales y estado predominante por periodo.';

CREATE TABLE seguimiento.craving_unidad (
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    promedio numeric(3, 2),
    causa_promedio seguimiento.causa_no_calculada_enum,
    tendencia seguimiento.tendencia_enum NOT NULL,
    variacion_porcentual numeric(7, 2),
    causa_tendencia seguimiento.causa_no_calculada_enum,
    n_diario integer NOT NULL DEFAULT 0,
    n_chat integer NOT NULL DEFAULT 0,
    total_registros integer NOT NULL DEFAULT 0,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_craving_unidad PRIMARY KEY (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_craving_unidad_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_craving_unidad_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_craving_unidad_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_craving_unidad_valores CHECK (
        (promedio IS NULL OR promedio BETWEEN 1 AND 5) AND n_diario >= 0 AND n_chat >= 0
        AND total_registros = n_diario + n_chat
    ),
    CONSTRAINT ck_craving_unidad_causas CHECK (
        (promedio IS NULL) = (causa_promedio IS NOT NULL) AND (tendencia = 'NO_CALCULADA') = (causa_tendencia IS NOT NULL)
    ),
    CONSTRAINT ck_craving_unidad_trazabilidad CHECK (
        starts_with(version_regla, 'RF-62_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.craving_unidad IS 'RF-62: promedio y tendencia de craving por unidad temporal.';

CREATE TABLE seguimiento.episodios_craving (
    id_alerta uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario uuid NOT NULL,
    tipo_alerta administrativo.tipo_alerta_enum NOT NULL DEFAULT 'CRAVING_ELEVADO',
    origen seguimiento.origen_episodio_enum NOT NULL,
    id_registro_origen uuid NOT NULL,
    nivel numeric(3, 2) NOT NULL,
    nivel_original numeric(4, 2),
    umbral numeric(3, 2),
    fecha_episodio timestamptz NOT NULL,
    fecha_local date GENERATED ALWAYS AS (seguimiento.fn_dia_local(fecha_episodio)) STORED,
    id_unidad_temporal uuid,
    estado_unidad seguimiento.estado_unidad_enum NOT NULL,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_episodios_craving_origen UNIQUE (id_registro_origen),
    CONSTRAINT fk_episodios_craving_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_episodios_craving_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_episodios_craving_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_episodios_craving_tipo CHECK (tipo_alerta = 'CRAVING_ELEVADO'),
    CONSTRAINT ck_episodios_craving_nivel CHECK (nivel BETWEEN 1 AND 5),
    CONSTRAINT ck_episodios_craving_umbral CHECK ((umbral IS NULL) = (origen = 'SOS') AND (origen = 'SOS' OR nivel > umbral)),
    CONSTRAINT ck_episodios_craving_original CHECK (origen = 'SOS' OR nivel_original IS NOT NULL),
    CONSTRAINT ck_episodios_craving_unidad CHECK ((id_unidad_temporal IS NOT NULL) = (estado_unidad IN ('ASIGNADA', 'PROGRAMA_COMPLETADO'))),
    CONSTRAINT ck_episodios_craving_trazabilidad CHECK (
        starts_with(version_regla, 'RF-63_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
CREATE INDEX ix_episodios_craving_usuario ON seguimiento.episodios_craving (id_usuario, fecha_episodio DESC);
CREATE INDEX ix_episodios_craving_unidad ON seguimiento.episodios_craving (id_usuario, id_unidad_temporal);
COMMENT ON TABLE seguimiento.episodios_craving IS 'RF-63: episodios de craving elevado (diario, chat y SOS). Inmutable.';

CREATE TABLE seguimiento.asociaciones_emocion_craving (
    id_usuario uuid PRIMARY KEY,
    promedio_por_categoria jsonb NOT NULL DEFAULT '{}',
    categoria_mayor text[],
    promedio_maximo numeric(3, 2),
    minimo_utilizado integer NOT NULL,
    observacion varchar(500),
    estado_calculo seguimiento.estado_calculo_enum NOT NULL,
    causa seguimiento.causa_no_calculada_enum,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_asociaciones_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_asociaciones_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_asociaciones_valores CHECK (
        jsonb_typeof(promedio_por_categoria) = 'object' AND minimo_utilizado > 0
        AND (promedio_maximo IS NULL OR promedio_maximo BETWEEN 1 AND 5)
    ),
    CONSTRAINT ck_asociaciones_estado CHECK (
        (estado_calculo = 'CALCULADA') = (cardinality(categoria_mayor) > 0 AND promedio_maximo IS NOT NULL)
        AND (estado_calculo = 'NO_CALCULADA') = (causa IS NOT NULL)
    ),
    CONSTRAINT ck_asociaciones_trazabilidad CHECK (
        starts_with(version_regla, 'RF-64_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.asociaciones_emocion_craving IS 'RF-64: promedio de craving por estado emocional y categoría con mayor promedio.';

CREATE TABLE seguimiento.adherencia_sesiones (
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    porcentaje numeric(4, 1),
    completadas integer NOT NULL DEFAULT 0,
    programadas integer NOT NULL DEFAULT 0,
    fecha_calculo timestamptz NOT NULL,
    advertencia_inconsistencia boolean NOT NULL DEFAULT false,
    estado_calculo seguimiento.estado_calculo_enum NOT NULL,
    causa seguimiento.causa_no_calculada_enum,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_adherencia_sesiones PRIMARY KEY (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_adherencia_sesiones_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_adherencia_sesiones_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_adherencia_sesiones_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_adherencia_sesiones_valores CHECK (
        (porcentaje IS NULL OR porcentaje BETWEEN 0 AND 100) AND completadas >= 0 AND programadas >= 0
    ),
    CONSTRAINT ck_adherencia_sesiones_estado CHECK (
        (estado_calculo = 'CALCULADA') = (porcentaje IS NOT NULL) AND (estado_calculo = 'NO_CALCULADA') = (causa IS NOT NULL)
    ),
    CONSTRAINT ck_adherencia_sesiones_trazabilidad CHECK (
        starts_with(version_regla, 'RF-65_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.adherencia_sesiones IS 'RF-65: porcentaje de sesiones de chat completadas por unidad.';

CREATE TABLE seguimiento.uso_diario (
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    frecuencia_uso integer NOT NULL DEFAULT 0,
    porcentaje numeric(4, 1),
    referencia_utilizada seguimiento.referencia_cumplimiento_enum NOT NULL,
    marca_temporal_fuente timestamptz,
    estado_calculo seguimiento.estado_calculo_enum NOT NULL,
    causa seguimiento.causa_no_calculada_enum,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_uso_diario PRIMARY KEY (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_uso_diario_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_uso_diario_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_uso_diario_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_uso_diario_valores CHECK (frecuencia_uso >= 0 AND (porcentaje IS NULL OR porcentaje BETWEEN 0 AND 100)),
    CONSTRAINT ck_uso_diario_estado CHECK (
        (estado_calculo = 'CALCULADA') = (porcentaje IS NOT NULL) AND (estado_calculo = 'NO_CALCULADA') = (causa IS NOT NULL)
    ),
    CONSTRAINT ck_uso_diario_trazabilidad CHECK (
        starts_with(version_regla, 'RF-66_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.uso_diario IS 'RF-66: uso del diario por unidad (consumo de RF-50).';

CREATE TABLE seguimiento.adherencia_global (
    id_adherencia uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    indice numeric(4, 1),
    causa_indice seguimiento.causa_no_calculada_enum,
    componente_chat numeric(4, 1),
    causa_chat seguimiento.causa_no_calculada_enum,
    componente_diario numeric(4, 1),
    causa_diario seguimiento.causa_no_calculada_enum,
    componente_gamificacion numeric(4, 1),
    causa_gamificacion seguimiento.causa_no_calculada_enum,
    componente_notificaciones numeric(4, 1),
    causa_notificaciones seguimiento.causa_no_calculada_enum,
    pesos_efectivos jsonb NOT NULL,
    observacion varchar(500),
    tipo_valor seguimiento.tipo_valor_enum NOT NULL DEFAULT 'PROVISIONAL',
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_adherencia_global_unidad UNIQUE (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_adherencia_global_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_adherencia_global_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_adherencia_global_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_adherencia_global_rangos CHECK (
        (indice IS NULL OR indice BETWEEN 0 AND 100)
        AND (componente_chat IS NULL OR componente_chat BETWEEN 0 AND 100)
        AND (componente_diario IS NULL OR componente_diario BETWEEN 0 AND 100)
        AND (componente_gamificacion IS NULL OR componente_gamificacion BETWEEN 0 AND 100)
        AND (componente_notificaciones IS NULL OR componente_notificaciones BETWEEN 0 AND 100)
    ),
    CONSTRAINT ck_adherencia_global_componentes CHECK (
        num_nonnulls(componente_chat, causa_chat) = 1
        AND num_nonnulls(componente_diario, causa_diario) = 1
        AND num_nonnulls(componente_gamificacion, causa_gamificacion) = 1
        AND num_nonnulls(componente_notificaciones, causa_notificaciones) = 1
        AND num_nonnulls(indice, causa_indice) = 1
    ),
    CONSTRAINT ck_adherencia_global_minimo CHECK (
        componente_chat IS NOT NULL OR componente_diario IS NOT NULL OR indice IS NULL
    ),
    CONSTRAINT ck_adherencia_global_trazabilidad CHECK (
        starts_with(version_regla, 'RF-67_') AND jsonb_typeof(pesos_efectivos) = 'object'
        AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.adherencia_global IS 'RF-67: índice de adherencia global (chat, diario, gamificación y notificaciones); DEFINITIVO al cierre (inmutable).';

CREATE TABLE seguimiento.inactividad (
    id_alerta uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario uuid NOT NULL,
    tipo_alerta administrativo.tipo_alerta_enum NOT NULL DEFAULT 'INACTIVIDAD',
    estado_senal seguimiento.estado_senal_enum NOT NULL DEFAULT 'ACTIVA',
    dias_inactivo integer NOT NULL,
    fecha_ultima_interaccion date NOT NULL,
    fecha_deteccion timestamptz NOT NULL DEFAULT now(),
    fecha_ultima_evaluacion date NOT NULL,
    fecha_resolucion timestamptz,
    umbral_usado integer NOT NULL,
    id_unidad_temporal uuid,
    estado_unidad seguimiento.estado_unidad_enum NOT NULL,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_inactividad_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_inactividad_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_inactividad_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_inactividad_tipo CHECK (tipo_alerta = 'INACTIVIDAD'),
    CONSTRAINT ck_inactividad_valores CHECK (dias_inactivo > 0 AND umbral_usado > 0),
    CONSTRAINT ck_inactividad_resolucion CHECK ((estado_senal = 'RESUELTA') = (fecha_resolucion IS NOT NULL)),
    CONSTRAINT ck_inactividad_unidad CHECK ((id_unidad_temporal IS NOT NULL) = (estado_unidad IN ('ASIGNADA', 'PROGRAMA_COMPLETADO'))),
    CONSTRAINT ck_inactividad_trazabilidad CHECK (
        starts_with(version_regla, 'RF-68_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
CREATE UNIQUE INDEX uq_inactividad_activa ON seguimiento.inactividad (id_usuario) WHERE estado_senal = 'ACTIVA';
CREATE INDEX ix_inactividad_usuario ON seguimiento.inactividad (id_usuario, fecha_deteccion DESC);
COMMENT ON TABLE seguimiento.inactividad IS 'RF-68: periodos de inactividad; una señal ACTIVA por usuario, RESUELTA es inmutable.';

CREATE TABLE seguimiento.puntajes_progreso (
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    puntaje numeric(5, 2),
    causa seguimiento.causa_no_calculada_enum,
    valor_consumo numeric(5, 2),
    valor_adherencia numeric(5, 2),
    valor_emocional numeric(5, 2),
    pesos_utilizados jsonb NOT NULL,
    tabla_puntaje_utilizada jsonb NOT NULL,
    indicadores_incluidos text[] NOT NULL DEFAULT '{}',
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    CONSTRAINT pk_puntajes_progreso PRIMARY KEY (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_puntajes_progreso_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_puntajes_progreso_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_puntajes_progreso_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_puntajes_progreso_valores CHECK (
        (puntaje IS NULL OR puntaje BETWEEN 0 AND 100)
        AND (valor_consumo IS NULL OR valor_consumo BETWEEN 0 AND 100)
        AND (valor_adherencia IS NULL OR valor_adherencia BETWEEN 0 AND 100)
        AND (valor_emocional IS NULL OR valor_emocional BETWEEN 0 AND 100)
        AND num_nonnulls(puntaje, causa) = 1
    ),
    CONSTRAINT ck_puntajes_progreso_trazabilidad CHECK (
        starts_with(version_regla, 'RF-69_') AND jsonb_typeof(pesos_utilizados) = 'object'
        AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.puntajes_progreso IS 'RF-69: puntaje de progreso general por unidad cerrada. Inmutable.';

CREATE TABLE seguimiento.niveles_progreso (
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    nivel seguimiento.nivel_progreso_enum NOT NULL,
    causa seguimiento.causa_no_calculada_enum,
    puntaje numeric(5, 2),
    rangos_aplicados jsonb NOT NULL,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    CONSTRAINT pk_niveles_progreso PRIMARY KEY (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_niveles_progreso_puntaje FOREIGN KEY (id_usuario, id_unidad_temporal)
        REFERENCES seguimiento.puntajes_progreso (id_usuario, id_unidad_temporal) ON DELETE CASCADE,
    CONSTRAINT fk_niveles_progreso_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_niveles_progreso_clasificable CHECK (
        (nivel = 'NO_CLASIFICABLE') = (puntaje IS NULL) AND (nivel = 'NO_CLASIFICABLE') = (causa IS NOT NULL)
        AND (puntaje IS NULL OR puntaje BETWEEN 0 AND 100)
    ),
    CONSTRAINT ck_niveles_progreso_trazabilidad CHECK (
        starts_with(version_regla, 'RF-70_') AND jsonb_typeof(rangos_aplicados) = 'array'
        AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.niveles_progreso IS 'RF-70: nivel de progreso por unidad cerrada (CONSOLIDADO es provisional). Inmutable.';

CREATE TABLE seguimiento.catalogo_logros (
    codigo_logro varchar(10) PRIMARY KEY,
    nombre varchar(120) NOT NULL,
    condicion text NOT NULL,
    indicador_base seguimiento.indicador_enum NOT NULL,
    rf_base varchar(60) NOT NULL,
    activo boolean NOT NULL DEFAULT true,
    CONSTRAINT fk_catalogo_logros_indicador FOREIGN KEY (indicador_base)
        REFERENCES seguimiento.catalogo_indicadores (indicador) ON DELETE RESTRICT,
    CONSTRAINT ck_catalogo_logros_codigo CHECK (codigo_logro ~ '^LOG-[0-9]{2}$')
);
COMMENT ON TABLE seguimiento.catalogo_logros IS 'RF-72: catálogo de logros conductuales (LOG-01..06, aprobados por psicología 2026-12-01). Solo cambia activo.';

CREATE TABLE seguimiento.hitos_logro (
    id_hito uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario uuid NOT NULL,
    codigo_logro varchar(10) NOT NULL,
    fecha_cumplimiento timestamptz NOT NULL,
    condicion_snapshot text NOT NULL,
    indicador_base seguimiento.indicador_enum NOT NULL,
    valor_alcanzado numeric,
    id_unidad_temporal uuid,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    CONSTRAINT uq_hitos_logro_usuario UNIQUE (id_usuario, codigo_logro),
    CONSTRAINT fk_hitos_logro_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_hitos_logro_logro FOREIGN KEY (codigo_logro) REFERENCES seguimiento.catalogo_logros (codigo_logro) ON DELETE RESTRICT,
    CONSTRAINT fk_hitos_logro_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_hitos_logro_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_hitos_logro_trazabilidad CHECK (
        starts_with(version_regla, 'RF-72_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.hitos_logro IS 'RF-72: hitos de logro alcanzados (uno por usuario y logro). Inmutable.';

CREATE TABLE seguimiento.plantillas_retroalimentacion (
    nivel seguimiento.nivel_progreso_enum NOT NULL,
    version integer NOT NULL,
    texto text NOT NULL,
    vigente boolean NOT NULL DEFAULT true,
    fecha_creacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_plantillas_retroalimentacion PRIMARY KEY (nivel, version),
    CONSTRAINT ck_plantillas_retroalimentacion_nivel CHECK (nivel <> 'NO_CLASIFICABLE'),
    CONSTRAINT ck_plantillas_retroalimentacion_valores CHECK (version > 0 AND btrim(texto) <> '')
);
CREATE UNIQUE INDEX uq_plantillas_retroalimentacion_vigente ON seguimiento.plantillas_retroalimentacion (nivel) WHERE vigente;
COMMENT ON TABLE seguimiento.plantillas_retroalimentacion IS 'RF-74: plantillas de retroalimentación por nivel y versión. Sin semilla: textos pendientes de psicología. Solo cambia vigente.';

CREATE TABLE seguimiento.retroalimentaciones (
    id_retroalimentacion uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    nivel seguimiento.nivel_progreso_enum NOT NULL,
    version_plantilla integer NOT NULL,
    mensaje text NOT NULL,
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL,
    CONSTRAINT uq_retroalimentaciones_unidad UNIQUE (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_retroalimentaciones_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_retroalimentaciones_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_retroalimentaciones_plantilla FOREIGN KEY (nivel, version_plantilla)
        REFERENCES seguimiento.plantillas_retroalimentacion (nivel, version) ON DELETE RESTRICT,
    CONSTRAINT fk_retroalimentaciones_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_retroalimentaciones_mensaje CHECK (btrim(mensaje) <> ''),
    CONSTRAINT ck_retroalimentaciones_trazabilidad CHECK (
        starts_with(version_regla, 'RF-74_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.retroalimentaciones IS 'RF-74: mensaje de retroalimentación por unidad cerrada. Inmutable.';

-- -----------------------------------------------------------------------------
-- 7. Proceso programado, cohorte y bitácora (RF-75, RF-78, RF-81, RF-82)
-- -----------------------------------------------------------------------------
CREATE TABLE seguimiento.ejecuciones_programadas (
    id_ejecucion uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fecha_ejecucion date NOT NULL,
    estado seguimiento.estado_ejecucion_enum NOT NULL DEFAULT 'EN_CURSO',
    fecha_inicio timestamptz NOT NULL DEFAULT now(),
    fecha_fin timestamptz,
    usuarios_procesados integer NOT NULL DEFAULT 0,
    usuarios_omitidos integer NOT NULL DEFAULT 0,
    usuarios_fallidos integer NOT NULL DEFAULT 0,
    sesiones_abandonadas_consolidadas integer NOT NULL DEFAULT 0,
    unidades_cerradas integer NOT NULL DEFAULT 0,
    registros_retroetiquetados integer NOT NULL DEFAULT 0,
    fallos jsonb NOT NULL DEFAULT '[]',
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_ejecuciones_programadas_fin CHECK ((estado = 'EN_CURSO') = (fecha_fin IS NULL) AND (fecha_fin IS NULL OR fecha_fin >= fecha_inicio)),
    CONSTRAINT ck_ejecuciones_programadas_contadores CHECK (
        usuarios_procesados >= 0 AND usuarios_omitidos >= 0 AND usuarios_fallidos >= 0
        AND sesiones_abandonadas_consolidadas >= 0 AND unidades_cerradas >= 0 AND registros_retroetiquetados >= 0
        AND jsonb_typeof(fallos) = 'array'
    )
);
-- Nunca dos ejecuciones en paralelo.
CREATE UNIQUE INDEX uq_ejecuciones_programadas_en_curso ON seguimiento.ejecuciones_programadas (estado) WHERE estado = 'EN_CURSO';
CREATE INDEX ix_ejecuciones_programadas_fecha ON seguimiento.ejecuciones_programadas (fecha_ejecucion DESC);
COMMENT ON TABLE seguimiento.ejecuciones_programadas IS 'RF-75: ejecuciones del recálculo programado diario y sus contadores.';

CREATE TABLE seguimiento.ejecuciones_usuario (
    id_usuario uuid NOT NULL,
    fecha_ejecucion date NOT NULL,
    id_ejecucion uuid NOT NULL,
    resultado seguimiento.estado_recalculo_enum NOT NULL,
    detalle_error varchar(1000),
    ultima_ejecucion_exitosa timestamptz,
    fecha_registro timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_ejecuciones_usuario PRIMARY KEY (id_usuario, fecha_ejecucion),
    CONSTRAINT fk_ejecuciones_usuario_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_ejecuciones_usuario_ejecucion FOREIGN KEY (id_ejecucion) REFERENCES seguimiento.ejecuciones_programadas (id_ejecucion) ON DELETE RESTRICT,
    CONSTRAINT ck_ejecuciones_usuario_exito CHECK (resultado <> 'EXITOSO' OR ultima_ejecucion_exitosa IS NOT NULL)
);
COMMENT ON TABLE seguimiento.ejecuciones_usuario IS 'RF-75: idempotencia del proceso programado por usuario y fecha.';

CREATE TABLE seguimiento.cierres_unidad (
    id_usuario uuid NOT NULL,
    id_unidad_temporal uuid NOT NULL,
    orden_unidad integer NOT NULL,
    fecha_cierre timestamptz NOT NULL DEFAULT now(),
    racha_al_cierre integer NOT NULL DEFAULT 0,
    id_ejecucion uuid,
    CONSTRAINT pk_cierres_unidad PRIMARY KEY (id_usuario, id_unidad_temporal),
    CONSTRAINT fk_cierres_unidad_usuario FOREIGN KEY (id_usuario) REFERENCES usuario.usuarios (id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_cierres_unidad_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_cierres_unidad_ejecucion FOREIGN KEY (id_ejecucion) REFERENCES seguimiento.ejecuciones_programadas (id_ejecucion) ON DELETE RESTRICT,
    CONSTRAINT ck_cierres_unidad_valores CHECK (orden_unidad > 0 AND racha_al_cierre >= 0)
);
COMMENT ON TABLE seguimiento.cierres_unidad IS 'RF-75/RF-71: cierre de cada unidad temporal por usuario (una sola vez, inmutable).';

CREATE TABLE seguimiento.vista_cohorte (
    id_vista uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    id_cohorte uuid NOT NULL,
    id_unidad_temporal uuid,
    modalidad chat.modalidad_enum,
    total_participantes integer NOT NULL DEFAULT 0,
    distribucion_niveles jsonb NOT NULL DEFAULT '{}',
    adherencia_promedio numeric(4, 1),
    alertas_pendientes jsonb NOT NULL DEFAULT '{}',
    version_regla varchar(20) NOT NULL,
    parametros_usados jsonb NOT NULL,
    referencia_datos_fuente jsonb NOT NULL,
    timestamp_calculo timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_vista_cohorte_segmento UNIQUE NULLS NOT DISTINCT (id_cohorte, id_unidad_temporal, modalidad),
    CONSTRAINT fk_vista_cohorte_unidad FOREIGN KEY (id_unidad_temporal) REFERENCES cronograma.unidades_temporales (id_unidad_temporal) ON DELETE RESTRICT,
    CONSTRAINT fk_vista_cohorte_regla FOREIGN KEY (version_regla) REFERENCES seguimiento.reglas_calculo (version_regla) ON DELETE RESTRICT,
    CONSTRAINT ck_vista_cohorte_valores CHECK (
        total_participantes >= 0 AND (adherencia_promedio IS NULL OR adherencia_promedio BETWEEN 0 AND 100)
        AND jsonb_typeof(distribucion_niveles) = 'object' AND jsonb_typeof(alertas_pendientes) = 'object'
    ),
    CONSTRAINT ck_vista_cohorte_trazabilidad CHECK (
        starts_with(version_regla, 'RF-78_') AND jsonb_typeof(parametros_usados) = 'object' AND jsonb_typeof(referencia_datos_fuente) = 'object'
    )
);
COMMENT ON TABLE seguimiento.vista_cohorte IS 'RF-78: snapshot agregado por cohorte (id_cohorte sin FK); unidad nula = situación actual, modalidad nula = todas.';

CREATE TABLE seguimiento.bitacora_recalculo (
    id_bitacora bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo_proceso seguimiento.tipo_proceso_enum NOT NULL,
    id_usuario uuid,
    fuente seguimiento.fuente_evento_enum,
    id_evento_origen uuid,
    indicadores_procesados jsonb NOT NULL DEFAULT '[]',
    estado seguimiento.estado_recalculo_enum NOT NULL,
    duracion_ms integer NOT NULL DEFAULT 0,
    detalle_error varchar(1000),
    revision_tecnica boolean NOT NULL DEFAULT false,
    fecha_registro timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_bitacora_recalculo_valores CHECK (duracion_ms >= 0 AND jsonb_typeof(indicadores_procesados) = 'array'),
    CONSTRAINT ck_bitacora_recalculo_error CHECK (estado = 'EXITOSO' OR detalle_error IS NOT NULL)
);
CREATE INDEX ix_bitacora_recalculo_usuario ON seguimiento.bitacora_recalculo (id_usuario, fecha_registro DESC);
CREATE INDEX ix_bitacora_recalculo_revision ON seguimiento.bitacora_recalculo (fecha_registro) WHERE revision_tecnica;
COMMENT ON TABLE seguimiento.bitacora_recalculo IS 'RF-82: bitácora inmutable de consolidaciones y recálculos (id_usuario sin FK: sobrevive a la supresión).';

CREATE TABLE seguimiento.accesos_denegados (
    id_acceso bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_solicitante uuid,
    rol_solicitante varchar(30),
    codigo_participante_consultado varchar(16),
    tipo_consulta varchar(60) NOT NULL,
    motivo varchar(500),
    fecha_registro timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_accesos_denegados_tipo CHECK (btrim(tipo_consulta) <> '')
);
CREATE INDEX ix_accesos_denegados_fecha ON seguimiento.accesos_denegados (fecha_registro DESC);
COMMENT ON TABLE seguimiento.accesos_denegados IS 'RF-81: trazabilidad inmutable de intentos de consulta denegados.';

-- -----------------------------------------------------------------------------
-- 8. Semillas (antes de los triggers de inmutabilidad)
-- -----------------------------------------------------------------------------
INSERT INTO seguimiento.parametros (tipo_parametro, valor, unidad_medida, rf_origen) VALUES
    ('CRAVING_ELEVADO', '3', 'puntaje', 'RF-63'),
    ('INACTIVIDAD', '7', 'días', 'RF-68'),
    ('AUSENCIA_RUPTURA_RACHA', '2', 'días', 'RF-59'),
    ('NIVEL_CRAVING_SOS', '3', 'puntaje', 'RF-63'),
    ('CLASIFICACION_PROGRESO', '[{"nivel":"INICIAL","min":0,"max":25},{"nivel":"EN_AVANCE","min":25,"max":50},{"nivel":"AVANZADO","min":50,"max":75},{"nivel":"CONSOLIDADO","min":75,"max":100}]', 'porcentaje', 'RF-70'),
    ('UMBRAL_TENDENCIA', '10', 'porcentaje', 'RF-58, RF-62'),
    ('RANGO_FRECUENCIA_DIARIA', '50', 'episodios', 'RF-57'),
    ('MINIMO_ENTRADAS_ANALISIS', '5', 'entradas', 'RF-60, RF-64'),
    ('PESOS_ADHERENCIA', '{"chat":0.5,"diario":0.3,"gamificacion":0.1,"notificaciones":0.1}', 'proporción', 'RF-67'),
    ('PESOS_PROGRESO', '{"consumo":0.4,"adherencia":0.4,"emocional":0.2}', 'proporción', 'RF-69'),
    ('PUNTAJE_EMOCIONAL', '{"MOTIVADO":100,"NEUTRO":60,"IRRITABLE":40,"TRISTE":30,"ANSIOSO":20}', 'puntaje', 'RF-69'),
    ('REFERENCIA_CUMPLIMIENTO_DIARIO', '"OPTIMO"', 'categoría', 'RF-66'),
    ('HORAS_ABANDONO_SESION', '24', 'horas', 'RF-53, RF-75');

INSERT INTO seguimiento.catalogo_indicadores (indicador, rf, nombre) VALUES
    ('FRECUENCIA_CONSUMO', 'RF-57', 'Frecuencia diaria y semanal de vapeo'),
    ('TENDENCIA_CONSUMO', 'RF-58', 'Tendencia de frecuencia de vapeo'),
    ('RACHA', 'RF-59', 'Racha activa de días sin vapeo'),
    ('PATRONES_CRAVING', 'RF-60', 'Patrones temporales de craving'),
    ('DISTRIBUCION_EMOCIONAL', 'RF-61', 'Distribución y estado emocional predominante'),
    ('CRAVING_UNIDAD', 'RF-62', 'Promedio y tendencia de craving por unidad'),
    ('EPISODIOS_CRAVING', 'RF-63', 'Episodios de craving elevado'),
    ('ASOCIACION_EMOCION_CRAVING', 'RF-64', 'Asociación emoción–craving'),
    ('ADHERENCIA_SESIONES', 'RF-65', 'Porcentaje de sesiones de chat completadas'),
    ('USO_DIARIO', 'RF-66', 'Uso del diario'),
    ('ADHERENCIA_GLOBAL', 'RF-67', 'Índice de adherencia global'),
    ('INACTIVIDAD', 'RF-68', 'Periodos de inactividad'),
    ('PUNTAJE_PROGRESO', 'RF-69', 'Puntaje de progreso general'),
    ('NIVEL_PROGRESO', 'RF-70', 'Nivel de progreso'),
    ('LOGROS', 'RF-72', 'Logros conductuales'),
    ('RETROALIMENTACION', 'RF-74', 'Retroalimentación textual'),
    ('VISTA_COHORTE', 'RF-78', 'Vista agregada de la cohorte');

-- Versión vigente de cada RF en Especificacion Requerimientos.xlsx (2026-12-01).
INSERT INTO seguimiento.reglas_calculo (version_regla, indicador) VALUES
    ('RF-57_v1.2', 'FRECUENCIA_CONSUMO'),
    ('RF-58_v2.0', 'TENDENCIA_CONSUMO'),
    ('RF-59_v2.2', 'RACHA'),
    ('RF-60_v1.1', 'PATRONES_CRAVING'),
    ('RF-61_v1.1', 'DISTRIBUCION_EMOCIONAL'),
    ('RF-62_v1.1', 'CRAVING_UNIDAD'),
    ('RF-63_v2.1', 'EPISODIOS_CRAVING'),
    ('RF-64_v1.1', 'ASOCIACION_EMOCION_CRAVING'),
    ('RF-65_v1.1', 'ADHERENCIA_SESIONES'),
    ('RF-66_v2.0', 'USO_DIARIO'),
    ('RF-67_v2.1', 'ADHERENCIA_GLOBAL'),
    ('RF-68_v2.1', 'INACTIVIDAD'),
    ('RF-69_v2.0', 'PUNTAJE_PROGRESO'),
    ('RF-70_v1.2', 'NIVEL_PROGRESO'),
    ('RF-72_v1.2', 'LOGROS'),
    ('RF-74_v1.1', 'RETROALIMENTACION'),
    ('RF-78_v1.1', 'VISTA_COHORTE');

-- Anexo v2.1, hoja «Tabla de dependencias de recálc». RF-63 queda fuera (se
-- evalúa al consolidar y ante SOS). El orden respeta 69 → 70 → 72 → 74 y 78 al final.
INSERT INTO seguimiento.dependencias_recalculo (indicador, fuente_evento, orden_ejecucion)
SELECT d.indicador::seguimiento.indicador_enum, f.fuente::seguimiento.fuente_evento_enum, d.orden
FROM (VALUES
    ('FRECUENCIA_CONSUMO', 10, ARRAY['NUEVA_SESION_CHAT']),
    ('TENDENCIA_CONSUMO', 20, ARRAY['NUEVA_SESION_CHAT', 'CIERRE_UNIDAD']),
    ('RACHA', 30, ARRAY['NUEVA_SESION_CHAT', 'NUEVA_ENTRADA_DIARIO', 'SOS_ACTIVADO', 'RECALCULO_PROGRAMADO']),
    ('PATRONES_CRAVING', 40, ARRAY['NUEVA_SESION_CHAT', 'NUEVA_ENTRADA_DIARIO']),
    ('DISTRIBUCION_EMOCIONAL', 50, ARRAY['NUEVA_ENTRADA_DIARIO']),
    ('CRAVING_UNIDAD', 60, ARRAY['NUEVA_SESION_CHAT', 'NUEVA_ENTRADA_DIARIO']),
    ('ASOCIACION_EMOCION_CRAVING', 70, ARRAY['NUEVA_ENTRADA_DIARIO']),
    ('ADHERENCIA_SESIONES', 80, ARRAY['NUEVA_SESION_CHAT', 'RECALCULO_PROGRAMADO']),
    ('USO_DIARIO', 90, ARRAY['NUEVA_ENTRADA_DIARIO', 'RECALCULO_PROGRAMADO']),
    ('ADHERENCIA_GLOBAL', 100, ARRAY['NUEVA_SESION_CHAT', 'NUEVA_ENTRADA_DIARIO', 'RECALCULO_PROGRAMADO', 'CIERRE_UNIDAD']),
    ('INACTIVIDAD', 110, ARRAY['NUEVA_SESION_CHAT', 'NUEVA_ENTRADA_DIARIO', 'SOS_ACTIVADO', 'RECALCULO_PROGRAMADO']),
    ('PUNTAJE_PROGRESO', 120, ARRAY['CIERRE_UNIDAD']),
    ('NIVEL_PROGRESO', 130, ARRAY['CIERRE_UNIDAD']),
    ('LOGROS', 140, ARRAY['NUEVA_SESION_CHAT', 'NUEVA_ENTRADA_DIARIO', 'CIERRE_UNIDAD']),
    ('RETROALIMENTACION', 150, ARRAY['CIERRE_UNIDAD']),
    ('VISTA_COHORTE', 160, ARRAY['RECALCULO_PROGRAMADO'])
) AS d(indicador, orden, fuentes)
CROSS JOIN LATERAL unnest(d.fuentes) AS f(fuente);

INSERT INTO seguimiento.catalogo_logros (codigo_logro, nombre, condicion, indicador_base, rf_base) VALUES
    ('LOG-01', 'Primera semana sin vapeo', 'racha_dias_sin_vapeo >= 7', 'RACHA', 'RF-59'),
    ('LOG-02', 'Reducción inicial de consumo', 'frecuencia_semanal_unidad (RF-57) < linea_base.frecuencia_consumo (RF-05)', 'FRECUENCIA_CONSUMO', 'RF-57, RF-05'),
    ('LOG-03', 'Participación constante en sesiones', 'adherencia_sesiones >= 80%', 'ADHERENCIA_SESIONES', 'RF-65'),
    ('LOG-04', 'Uso constante del diario', 'dias_con_entrada_unidad >= 3 (RF-50, vía RF-66)', 'USO_DIARIO', 'RF-66'),
    ('LOG-05', 'Avance sostenido en el programa', 'puntaje_progreso >= umbral de entrada a CONSOLIDADO (RF-79, por defecto 75)', 'PUNTAJE_PROGRESO', 'RF-69'),
    ('LOG-06', 'Reducción del deseo intenso de vapear', 'episodios_craving_elevado_unidad (RF-63) < episodios de la unidad anterior, con al menos 1 episodio en la unidad anterior', 'EPISODIOS_CRAVING', 'RF-63');

-- -----------------------------------------------------------------------------
-- 9. Triggers
-- -----------------------------------------------------------------------------
-- 9.1 fecha_actualizacion en tablas mutables
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'sesiones_chat', 'estado_indicadores', 'cola_recalculo', 'frecuencias_diarias', 'frecuencias_unidad',
        'tendencias_consumo', 'rachas', 'patrones_craving', 'distribuciones_emocionales', 'craving_unidad',
        'asociaciones_emocion_craving', 'adherencia_sesiones', 'uso_diario', 'adherencia_global', 'inactividad',
        'ejecuciones_programadas', 'vista_cohorte'
    ] LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%1$s_fecha BEFORE UPDATE ON seguimiento.%1$I FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_tocar_fecha_actualizacion()',
            t);
    END LOOP;
END;
$$;

-- 9.2 Inmutabilidad total (sin FK a usuario: nada que borrar en cascada)
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['bitacora_recalculo', 'accesos_denegados', 'parametros_historial', 'dependencias_recalculo', 'catalogo_indicadores'] LOOP
        EXECUTE format('CREATE TRIGGER trg_%1$s_inmutable BEFORE UPDATE OR DELETE ON seguimiento.%1$I FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion()', t);
    END LOOP;
END;
$$;

-- 9.3 Inmutables salvo el DELETE en cascada desde su padre
DO $$
DECLARE
    r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('episodios_craving', '''id_usuario'', ''usuario.usuarios'', ''id_usuario'''),
        ('puntajes_progreso', '''id_usuario'', ''usuario.usuarios'', ''id_usuario'''),
        ('niveles_progreso', '''id_usuario'', ''usuario.usuarios'', ''id_usuario'''),
        ('hitos_logro', '''id_usuario'', ''usuario.usuarios'', ''id_usuario'''),
        ('retroalimentaciones', '''id_usuario'', ''usuario.usuarios'', ''id_usuario'''),
        ('cierres_unidad', '''id_usuario'', ''usuario.usuarios'', ''id_usuario''')
    ) AS v(tabla, args) LOOP
        EXECUTE format('CREATE TRIGGER trg_%1$s_inmutable BEFORE UPDATE ON seguimiento.%1$I FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion()', r.tabla);
        EXECUTE format('CREATE TRIGGER trg_%1$s_borrado BEFORE DELETE ON seguimiento.%1$I FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion_salvo_cascada(%2$s)', r.tabla, r.args);
    END LOOP;
END;
$$;

CREATE TRIGGER trg_senales_racha_borrado BEFORE DELETE ON seguimiento.senales_racha
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion_salvo_cascada('id_usuario', 'usuario.usuarios', 'id_usuario');
CREATE TRIGGER trg_tendencias_consumo_borrado BEFORE DELETE ON seguimiento.tendencias_consumo
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion_salvo_cascada('id_usuario', 'usuario.usuarios', 'id_usuario');
CREATE TRIGGER trg_adherencia_global_borrado BEFORE DELETE ON seguimiento.adherencia_global
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion_salvo_cascada('id_usuario', 'usuario.usuarios', 'id_usuario');
CREATE TRIGGER trg_inactividad_borrado BEFORE DELETE ON seguimiento.inactividad
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion_salvo_cascada('id_usuario', 'usuario.usuarios', 'id_usuario');
CREATE TRIGGER trg_sesiones_chat_borrado BEFORE DELETE ON seguimiento.sesiones_chat
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion_salvo_cascada(
        'id_sesion', 'chat.sesiones', 'id_sesion', 'id_usuario', 'usuario.usuarios', 'id_usuario');
CREATE TRIGGER trg_variables_sesion_borrado BEFORE DELETE ON seguimiento.variables_sesion
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion_salvo_cascada(
        'id_interaccion', 'chat.interacciones', 'id_interaccion', 'id_sesion', 'seguimiento.sesiones_chat', 'id_sesion',
        'id_usuario', 'usuario.usuarios', 'id_usuario');
CREATE TRIGGER trg_entradas_diario_borrado BEFORE DELETE ON seguimiento.entradas_diario
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion_salvo_cascada(
        'id_entrada', 'diario.entradas', 'id_entrada', 'id_usuario', 'usuario.usuarios', 'id_usuario');

CREATE TRIGGER trg_variables_sesion_fecha_dia BEFORE INSERT ON seguimiento.variables_sesion
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_variables_sesion_fecha_dia();
CREATE TRIGGER trg_variables_sesion_retroetiquetado BEFORE UPDATE ON seguimiento.variables_sesion
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_solo_retroetiquetado();
CREATE TRIGGER trg_entradas_diario_retroetiquetado BEFORE UPDATE ON seguimiento.entradas_diario
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_solo_retroetiquetado();

-- 9.4 Bloqueo de TRUNCATE en tablas inmutables y catálogos
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'variables_sesion', 'entradas_diario', 'sesiones_chat', 'episodios_craving', 'puntajes_progreso',
        'niveles_progreso', 'hitos_logro', 'retroalimentaciones', 'cierres_unidad', 'bitacora_recalculo',
        'parametros_historial', 'parametros', 'senales_racha', 'reglas_calculo', 'catalogo_indicadores',
        'dependencias_recalculo', 'catalogo_logros', 'plantillas_retroalimentacion', 'accesos_denegados',
        'tendencias_consumo', 'adherencia_global', 'inactividad'
    ] LOOP
        EXECUTE format('CREATE TRIGGER trg_%1$s_no_truncate BEFORE TRUNCATE ON seguimiento.%1$I FOR EACH STATEMENT EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion()', t);
    END LOOP;
END;
$$;

-- 9.5 Catálogos donde solo cambia una bandera
CREATE FUNCTION seguimiento.fn_solo_cambia_bandera() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
            DETAIL = format('DELETE sobre %s.%s no permitido', TG_TABLE_SCHEMA, TG_TABLE_NAME);
    END IF;
    IF (to_jsonb(NEW) - TG_ARGV[0]) IS DISTINCT FROM (to_jsonb(OLD) - TG_ARGV[0]) THEN
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
            DETAIL = format('en %s.%s solo cambia %s', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_ARGV[0]);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_reglas_calculo_vigente BEFORE UPDATE OR DELETE ON seguimiento.reglas_calculo
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_solo_cambia_bandera('vigente');
CREATE TRIGGER trg_catalogo_logros_activo BEFORE UPDATE OR DELETE ON seguimiento.catalogo_logros
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_solo_cambia_bandera('activo');
CREATE TRIGGER trg_plantillas_retroalimentacion_vigente BEFORE UPDATE OR DELETE ON seguimiento.plantillas_retroalimentacion
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_solo_cambia_bandera('vigente');
CREATE TRIGGER trg_senales_racha_consumida BEFORE UPDATE ON seguimiento.senales_racha
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_solo_cambia_bandera('consumida_en');

CREATE FUNCTION seguimiento.fn_senales_racha_consumo_unico() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF OLD.consumida_en IS NOT NULL OR NEW.consumida_en IS NULL THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422',
            DETAIL = 'consumida_en solo pasa de nulo a una fecha';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_senales_racha_consumo_unico BEFORE UPDATE OF consumida_en ON seguimiento.senales_racha
    FOR EACH ROW WHEN (OLD.consumida_en IS DISTINCT FROM NEW.consumida_en)
    EXECUTE FUNCTION seguimiento.fn_senales_racha_consumo_unico();

-- 9.6 Máquinas de estado
CREATE FUNCTION seguimiento.fn_sesiones_chat_transicion() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_fijas text[] := ARRAY['id_sesion', 'id_usuario', 'tipo_sesion', 'modalidad', 'tipo_dependencia',
                            'tipo_craving', 'fecha_inicio', 'fecha_creacion'];
    v_old jsonb := to_jsonb(OLD);
    v_new jsonb := to_jsonb(NEW);
BEGIN
    IF (SELECT bool_or(v_old -> c IS DISTINCT FROM v_new -> c) FROM unnest(v_fijas) c) THEN
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
            DETAIL = 'los datos de identidad y perfil de la sesión consolidada no cambian';
    END IF;
    IF OLD.estado_cierre <> NEW.estado_cierre AND NOT (OLD.estado_cierre = 'ABANDONADA' AND NEW.estado_cierre = 'COMPLETADA') THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422',
            DETAIL = format('estado_cierre %s -> %s', OLD.estado_cierre, NEW.estado_cierre);
    END IF;
    IF OLD.origen <> NEW.origen AND OLD.estado_cierre = NEW.estado_cierre THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422', DETAIL = 'origen solo cambia con ABANDONADA -> COMPLETADA';
    END IF;
    IF NEW.total_variables < OLD.total_variables OR NEW.fecha_fin < OLD.fecha_fin THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422',
            DETAIL = 'total_variables y fecha_fin no retroceden';
    END IF;
    IF OLD.estado_unidad <> 'PROVISIONAL'
       AND (OLD.id_unidad_temporal IS DISTINCT FROM NEW.id_unidad_temporal
            OR OLD.estado_unidad <> NEW.estado_unidad OR OLD.en_pausa <> NEW.en_pausa) THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422',
            DETAIL = 'la unidad solo se reasigna en un registro PROVISIONAL';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sesiones_chat_transicion BEFORE UPDATE ON seguimiento.sesiones_chat
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_sesiones_chat_transicion();

-- RF-58 / RF-67: un registro DEFINITIVO no cambia; PROVISIONAL solo avanza a DEFINITIVO.
CREATE FUNCTION seguimiento.fn_proteger_definitivo() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF OLD.tipo_valor = 'DEFINITIVO' THEN
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
            DETAIL = format('%s.%s: el valor DEFINITIVO no se modifica', TG_TABLE_SCHEMA, TG_TABLE_NAME);
    END IF;
    IF OLD.id_usuario <> NEW.id_usuario OR OLD.id_unidad_temporal <> NEW.id_unidad_temporal THEN
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403', DETAIL = 'usuario y unidad no cambian';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_tendencias_consumo_definitivo BEFORE UPDATE ON seguimiento.tendencias_consumo
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_proteger_definitivo();
CREATE TRIGGER trg_adherencia_global_definitivo BEFORE UPDATE ON seguimiento.adherencia_global
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_proteger_definitivo();

-- RF-68: ACTIVA -> RESUELTA; mientras está ACTIVA solo cambian días y evaluación.
CREATE FUNCTION seguimiento.fn_inactividad_transicion() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_mutables text[] := ARRAY['estado_senal', 'dias_inactivo', 'fecha_ultima_evaluacion', 'fecha_resolucion',
                               'parametros_usados', 'referencia_datos_fuente', 'timestamp_calculo', 'fecha_actualizacion'];
BEGIN
    IF OLD.estado_senal = 'RESUELTA' THEN
        IF NEW.estado_senal = 'ACTIVA' THEN
            RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422', DETAIL = 'inactividad RESUELTA -> ACTIVA';
        END IF;
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403', DETAIL = 'una inactividad RESUELTA no se modifica';
    END IF;
    IF (to_jsonb(NEW) - v_mutables) IS DISTINCT FROM (to_jsonb(OLD) - v_mutables) THEN
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403',
            DETAIL = 'en una inactividad ACTIVA solo cambian los días, la evaluación y la resolución';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_inactividad_transicion BEFORE UPDATE ON seguimiento.inactividad
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_inactividad_transicion();

-- RF-59: el máximo histórico de la racha nunca disminuye.
CREATE FUNCTION seguimiento.fn_rachas_maximo_monotono() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF NEW.maximo_historico_racha < OLD.maximo_historico_racha THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422',
            DETAIL = format('maximo_historico_racha %s -> %s', OLD.maximo_historico_racha, NEW.maximo_historico_racha);
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_rachas_maximo BEFORE UPDATE ON seguimiento.rachas
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_rachas_maximo_monotono();

-- 9.7 Parámetros (RF-79): versión, rol del administrador e historial
CREATE FUNCTION seguimiento.fn_es_rol_configurador(p_id_usuario uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT EXISTS (
        SELECT 1 FROM usuario.usuarios u
        WHERE u.id_usuario = p_id_usuario AND u.rol IN ('ADMINISTRATIVO', 'COORDINADOR_PSI')
    )
$$;

CREATE FUNCTION seguimiento.fn_parametros_antes_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF NEW.tipo_parametro <> OLD.tipo_parametro OR NEW.unidad_medida <> OLD.unidad_medida OR NEW.rf_origen <> OLD.rf_origen THEN
        RAISE EXCEPTION 'REGISTRO_INMUTABLE' USING ERRCODE = 'SG403', DETAIL = 'solo cambia el valor del parámetro';
    END IF;
    IF NEW.actualizado_por IS NULL OR NOT seguimiento.fn_es_rol_configurador(NEW.actualizado_por) THEN
        RAISE EXCEPTION 'ROL_NO_AUTORIZADO' USING ERRCODE = 'SG403',
            DETAIL = 'actualizado_por debe ser ADMINISTRATIVO o COORDINADOR_PSI';
    END IF;
    NEW.version := OLD.version + 1;
    NEW.fecha_actualizacion := now();
    RETURN NEW;
END;
$$;

CREATE FUNCTION seguimiento.fn_parametros_historial() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    INSERT INTO seguimiento.parametros_historial (tipo_parametro, valor_anterior, valor_nuevo, version, actualizado_por, fecha_cambio)
    VALUES (NEW.tipo_parametro, OLD.valor, NEW.valor, NEW.version, NEW.actualizado_por, NEW.fecha_actualizacion);
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_parametros_antes_update BEFORE UPDATE ON seguimiento.parametros
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_parametros_antes_update();
CREATE TRIGGER trg_parametros_historial AFTER UPDATE ON seguimiento.parametros
    FOR EACH ROW WHEN (OLD.valor IS DISTINCT FROM NEW.valor)
    EXECUTE FUNCTION seguimiento.fn_parametros_historial();
CREATE TRIGGER trg_parametros_sin_borrado BEFORE DELETE ON seguimiento.parametros
    FOR EACH ROW EXECUTE FUNCTION seguimiento.fn_bloquear_mutacion();

-- -----------------------------------------------------------------------------
-- 10. Vistas de apoyo (RF-59, RF-60, RF-62, RF-68)
-- -----------------------------------------------------------------------------
CREATE VIEW seguimiento.v_registros_craving WITH (security_invoker = true) AS
SELECT 'DIARIO'::seguimiento.origen_episodio_enum AS fuente,
       e.id_entrada AS id_registro,
       e.id_usuario,
       e.nivel_deseo_consumo::numeric(3, 2) AS nivel,
       e.fecha_hora_registro AS timestamp_registro,
       e.fecha_local,
       e.franja_horaria,
       e.dia_semana,
       e.id_unidad_temporal,
       e.estado_unidad,
       e.en_pausa
FROM seguimiento.entradas_diario e
WHERE NOT e.deseo_no_seguro AND e.id_usuario IS NOT NULL
UNION ALL
SELECT CASE WHEN s.tipo_sesion = 'SOS' THEN 'SOS' ELSE 'CHAT' END::seguimiento.origen_episodio_enum,
       v.id_interaccion,
       v.id_usuario,
       v.valor_normalizado,
       t.ts,
       v.fecha_dia_local,
       seguimiento.fn_franja_horaria(t.ts),
       seguimiento.fn_dia_semana(t.ts),
       v.id_unidad_temporal,
       v.estado_unidad,
       v.en_pausa
FROM seguimiento.variables_sesion v
JOIN seguimiento.sesiones_chat s ON s.id_sesion = v.id_sesion
CROSS JOIN LATERAL (
    SELECT CASE WHEN v.fecha_corregida THEN v.fecha_creacion_origen ELSE v.timestamp_interaccion END AS ts
) t
WHERE v.codigo_variable = 'NIVEL_CRAVING' AND v.valor_normalizado IS NOT NULL;
COMMENT ON VIEW seguimiento.v_registros_craving IS 'RF-60/RF-62: craving del diario (sin "no seguro") y del chat normalizado a 1–5.';

CREATE VIEW seguimiento.v_dias_interaccion WITH (security_invoker = true) AS
SELECT d.id_usuario, d.dia, bool_or(d.chat) AS con_chat, bool_or(NOT d.chat) AS con_diario
FROM (
    SELECT s.id_usuario, seguimiento.fn_dia_local(s.fecha_inicio) AS dia, true AS chat FROM seguimiento.sesiones_chat s
    UNION ALL
    SELECT s.id_usuario, seguimiento.fn_dia_local(s.fecha_fin), true FROM seguimiento.sesiones_chat s
    UNION ALL
    SELECT v.id_usuario, v.fecha_dia_local, true FROM seguimiento.variables_sesion v
    UNION ALL
    SELECT e.id_usuario, e.fecha_local, false FROM seguimiento.entradas_diario e WHERE e.id_usuario IS NOT NULL
) d
GROUP BY d.id_usuario, d.dia;
COMMENT ON VIEW seguimiento.v_dias_interaccion IS 'RF-59/RF-68: días UTC-5 con chat (incluidas SOS y abandonadas) o diario. M-06 llega por puerto en TS.';

-- -----------------------------------------------------------------------------
-- 11. Funciones de negocio ("procedimientos")
-- -----------------------------------------------------------------------------
-- 11.1 Consolidación (RF-53, RF-54, RF-55)
CREATE FUNCTION seguimiento.fn_asignar_unidad_temporal(p_id_usuario uuid, p_ts timestamptz)
RETURNS TABLE (r_id_unidad_temporal uuid, r_estado_unidad seguimiento.estado_unidad_enum, r_en_pausa boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
    v_ubic record;
    v_restriccion text;
    v_unidad uuid;
    v_estado seguimiento.estado_unidad_enum;
BEGIN
    BEGIN
        SELECT u.id_cronograma_usuario, u.id_cronograma, u.id_unidad_temporal, u.cronograma_finalizado
          INTO v_ubic
          FROM cronograma.fn_ubicacion_temporal_usuario(p_id_usuario, p_ts) u;
    EXCEPTION
        WHEN raise_exception THEN
            GET STACKED DIAGNOSTICS v_restriccion = CONSTRAINT_NAME;
            IF v_restriccion LIKE 'rf22\_%' THEN
                RETURN QUERY SELECT NULL::uuid, 'SIN_CRONOGRAMA'::seguimiento.estado_unidad_enum, false;
                RETURN;
            END IF;
            RETURN QUERY SELECT NULL::uuid, 'PROVISIONAL'::seguimiento.estado_unidad_enum, false;
            RETURN;
        WHEN OTHERS THEN
            -- RF-55: RF-22 no disponible -> etiqueta provisional sin bloquear la consolidación.
            RETURN QUERY SELECT NULL::uuid, 'PROVISIONAL'::seguimiento.estado_unidad_enum, false;
            RETURN;
    END;

    IF v_ubic.id_unidad_temporal IS NOT NULL THEN
        v_unidad := v_ubic.id_unidad_temporal;
        v_estado := 'ASIGNADA';
    ELSIF v_ubic.cronograma_finalizado THEN
        SELECT ut.id_unidad_temporal INTO v_unidad
          FROM cronograma.unidades_temporales ut
         WHERE ut.id_cronograma = v_ubic.id_cronograma
         ORDER BY ut.orden_unidad DESC LIMIT 1;
        v_estado := 'PROGRAMA_COMPLETADO';
    ELSE
        RETURN QUERY SELECT NULL::uuid, 'SIN_CRONOGRAMA'::seguimiento.estado_unidad_enum, false;
        RETURN;
    END IF;

    RETURN QUERY
    SELECT v_unidad, v_estado, EXISTS (
        SELECT 1 FROM cronograma.pausas_administrativas p
        WHERE p.id_cronograma_usuario = v_ubic.id_cronograma_usuario
          AND p.estado_pausa <> 'ANULADA'
          AND p_ts >= p.fecha_inicio_pausa AND p_ts < p.fecha_fin_pausa
    );
END;
$$;

-- p_variables: arreglo de {id_interaccion, indice_elemento?, codigo, valor,
-- timestamp_interaccion, fecha_creacion_origen, estado_etiquetado}, leído por TS
-- con VariablesEtiquetadasPort (sin acoplarse a las tablas del chat).
CREATE FUNCTION seguimiento.fn_consolidar_sesion_chat(
    p_id_sesion uuid,
    p_id_usuario uuid,
    p_origen seguimiento.origen_consolidacion_enum,
    p_estado_cierre seguimiento.estado_cierre_sesion_enum,
    p_tipo_sesion seguimiento.tipo_sesion_enum,
    p_modalidad chat.modalidad_enum,
    p_tipo_dependencia chat.tipo_dependencia_enum,
    p_tipo_craving chat.tipo_craving_enum,
    p_fecha_inicio timestamptz,
    p_fecha_fin timestamptz,
    p_variables jsonb DEFAULT '[]'
) RETURNS TABLE (
    r_resultado seguimiento.resultado_consolidacion_enum,
    r_variables_nuevas integer,
    r_tipo_sesion seguimiento.tipo_sesion_enum,
    r_estado_cierre seguimiento.estado_cierre_sesion_enum
)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_actual seguimiento.sesiones_chat%ROWTYPE;
    v_unidad record;
    v_nuevas integer := 0;
    v_max_frecuencia numeric;
    v_estado seguimiento.estado_cierre_sesion_enum;
BEGIN
    IF p_variables IS NULL OR jsonb_typeof(p_variables) <> 'array' THEN
        RAISE EXCEPTION 'VARIABLES_INVALIDAS' USING ERRCODE = 'SG400', DETAIL = 'p_variables debe ser un arreglo JSON';
    END IF;
    PERFORM 1 FROM chat.sesiones s WHERE s.id_sesion = p_id_sesion AND s.id_usuario = p_id_usuario;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'SESION_NO_ENCONTRADA' USING ERRCODE = 'SG404',
            DETAIL = format('id_sesion=%s no existe para el usuario', p_id_sesion);
    END IF;

    SELECT (valor #>> '{}')::numeric INTO v_max_frecuencia
      FROM seguimiento.parametros WHERE tipo_parametro = 'RANGO_FRECUENCIA_DIARIA';

    SELECT * INTO v_actual FROM seguimiento.sesiones_chat WHERE id_sesion = p_id_sesion FOR UPDATE;

    IF NOT FOUND THEN
        SELECT * INTO v_unidad FROM seguimiento.fn_asignar_unidad_temporal(p_id_usuario, p_fecha_inicio);
        INSERT INTO seguimiento.sesiones_chat (
            id_sesion, id_usuario, tipo_sesion, estado_cierre, origen, modalidad, tipo_dependencia, tipo_craving,
            fecha_inicio, fecha_fin, total_variables, id_unidad_temporal, estado_unidad, en_pausa
        ) VALUES (
            p_id_sesion, p_id_usuario, p_tipo_sesion, p_estado_cierre, p_origen, p_modalidad, p_tipo_dependencia,
            p_tipo_craving, p_fecha_inicio, p_fecha_fin, 0, v_unidad.r_id_unidad_temporal, v_unidad.r_estado_unidad,
            v_unidad.r_en_pausa
        )
        ON CONFLICT (id_sesion) DO NOTHING;
        IF NOT FOUND THEN
            -- Otra consolidación concurrente la insertó primero: sigue en modo actualización.
            SELECT * INTO v_actual FROM seguimiento.sesiones_chat WHERE id_sesion = p_id_sesion FOR UPDATE;
        END IF;
    END IF;
    IF v_actual.id_sesion IS NULL THEN
        v_estado := p_estado_cierre;
    ELSE
        v_estado := v_actual.estado_cierre;
    END IF;

    INSERT INTO seguimiento.variables_sesion (
        id_interaccion, indice_elemento, id_sesion, id_usuario, codigo_variable, valor, fuera_de_rango,
        timestamp_interaccion, fecha_creacion_origen, fecha_dia_local, estado_etiquetado,
        id_unidad_temporal, estado_unidad, en_pausa
    )
    SELECT x.id_interaccion, COALESCE(x.indice_elemento, 0), p_id_sesion, p_id_usuario, x.codigo, x.valor,
           x.codigo = 'FRECUENCIA_VAPEO' AND jsonb_typeof(x.valor) = 'number'
               AND (x.valor #>> '{}')::numeric > v_max_frecuencia,
           x.timestamp_interaccion, x.fecha_creacion_origen,
           seguimiento.fn_dia_local(x.timestamp_interaccion), -- el trigger lo recalcula
           x.estado_etiquetado, u.r_id_unidad_temporal, u.r_estado_unidad, u.r_en_pausa
    FROM jsonb_to_recordset(p_variables) AS x(
        id_interaccion uuid, indice_elemento smallint, codigo varchar, valor jsonb,
        timestamp_interaccion timestamptz, fecha_creacion_origen timestamptz,
        estado_etiquetado chat.estado_etiquetado_enum
    )
    CROSS JOIN LATERAL seguimiento.fn_asignar_unidad_temporal(
        p_id_usuario,
        CASE WHEN abs(extract(epoch FROM (x.timestamp_interaccion - x.fecha_creacion_origen))) > 86400
             THEN x.fecha_creacion_origen ELSE x.timestamp_interaccion END
    ) u
    ON CONFLICT (id_interaccion, indice_elemento) DO NOTHING;
    GET DIAGNOSTICS v_nuevas = ROW_COUNT;

    IF v_actual.id_sesion IS NULL THEN
        UPDATE seguimiento.sesiones_chat
           SET total_variables = (SELECT count(*) FROM seguimiento.variables_sesion WHERE id_sesion = p_id_sesion)
         WHERE id_sesion = p_id_sesion AND v_nuevas > 0;
        RETURN QUERY SELECT 'EXITOSA'::seguimiento.resultado_consolidacion_enum, v_nuevas, p_tipo_sesion, v_estado;
        RETURN;
    END IF;

    -- Ya consolidada: modo actualización ABANDONADA -> COMPLETADA o variables nuevas.
    IF v_actual.estado_cierre = 'ABANDONADA' AND p_estado_cierre = 'COMPLETADA' THEN
        v_estado := 'COMPLETADA';
    END IF;
    IF v_estado = v_actual.estado_cierre AND v_nuevas = 0 THEN
        RETURN QUERY SELECT CASE WHEN v_actual.estado_cierre = 'COMPLETADA' AND p_estado_cierre = 'ABANDONADA'
                                 THEN 'OMITIDA' ELSE 'SIN_CAMBIOS' END::seguimiento.resultado_consolidacion_enum,
                            0, v_actual.tipo_sesion, v_actual.estado_cierre;
        RETURN;
    END IF;

    UPDATE seguimiento.sesiones_chat
       SET estado_cierre = v_estado,
           origen = CASE WHEN v_estado <> v_actual.estado_cierre THEN p_origen ELSE origen END,
           fecha_fin = GREATEST(fecha_fin, p_fecha_fin),
           total_variables = (SELECT count(*) FROM seguimiento.variables_sesion WHERE id_sesion = p_id_sesion)
     WHERE id_sesion = p_id_sesion;
    RETURN QUERY SELECT 'EXITOSA'::seguimiento.resultado_consolidacion_enum, v_nuevas, v_actual.tipo_sesion, v_estado;
END;
$$;

-- Datos de la entrada leídos por TS con DatosDiarioSeguimientoPort (RF-51); nunca el texto.
CREATE FUNCTION seguimiento.fn_consolidar_entrada_diario(
    p_id_entrada uuid,
    p_id_usuario uuid,
    p_codigo_estado varchar,
    p_version_catalogo_estado integer,
    p_nivel_deseo_consumo smallint,
    p_deseo_no_seguro boolean,
    p_fecha_hora_registro timestamptz
) RETURNS TABLE (r_resultado seguimiento.resultado_consolidacion_enum)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_unidad record;
    v_filas integer;
BEGIN
    IF EXISTS (SELECT 1 FROM seguimiento.entradas_diario WHERE id_entrada = p_id_entrada) THEN
        RETURN QUERY SELECT 'OMITIDA'::seguimiento.resultado_consolidacion_enum;
        RETURN;
    END IF;
    SELECT * INTO v_unidad FROM seguimiento.fn_asignar_unidad_temporal(p_id_usuario, p_fecha_hora_registro);
    INSERT INTO seguimiento.entradas_diario (
        id_entrada, id_usuario, codigo_estado, version_catalogo_estado, nivel_deseo_consumo, deseo_no_seguro,
        fecha_hora_registro, id_unidad_temporal, estado_unidad, en_pausa
    ) VALUES (
        p_id_entrada, p_id_usuario, p_codigo_estado, p_version_catalogo_estado, p_nivel_deseo_consumo,
        COALESCE(p_deseo_no_seguro, false), p_fecha_hora_registro,
        v_unidad.r_id_unidad_temporal, v_unidad.r_estado_unidad, v_unidad.r_en_pausa
    )
    ON CONFLICT (id_entrada) DO NOTHING;
    GET DIAGNOSTICS v_filas = ROW_COUNT;
    RETURN QUERY SELECT CASE WHEN v_filas = 1 THEN 'EXITOSA' ELSE 'OMITIDA' END::seguimiento.resultado_consolidacion_enum;
END;
$$;

-- RF-55: reasigna la unidad a los registros PROVISIONAL cuando RF-22 responde.
CREATE FUNCTION seguimiento.fn_retroetiquetar_provisionales(p_limite integer DEFAULT 500)
RETURNS TABLE (r_tabla text, r_actualizados integer)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_n integer;
BEGIN
    IF p_limite IS NULL OR p_limite <= 0 THEN
        RAISE EXCEPTION 'LIMITE_INVALIDO' USING ERRCODE = 'SG400';
    END IF;

    WITH objetivo AS (
        SELECT s.id_sesion, u.*
        FROM (SELECT * FROM seguimiento.sesiones_chat WHERE estado_unidad = 'PROVISIONAL'
              ORDER BY fecha_inicio LIMIT p_limite FOR UPDATE SKIP LOCKED) s
        CROSS JOIN LATERAL seguimiento.fn_asignar_unidad_temporal(s.id_usuario, s.fecha_inicio) u
        WHERE u.r_estado_unidad <> 'PROVISIONAL'
    )
    UPDATE seguimiento.sesiones_chat t
       SET id_unidad_temporal = o.r_id_unidad_temporal, estado_unidad = o.r_estado_unidad, en_pausa = o.r_en_pausa
      FROM objetivo o WHERE t.id_sesion = o.id_sesion;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    r_tabla := 'sesiones_chat'; r_actualizados := v_n; RETURN NEXT;

    WITH objetivo AS (
        SELECT v.id_interaccion, v.indice_elemento, u.*
        FROM (SELECT * FROM seguimiento.variables_sesion WHERE estado_unidad = 'PROVISIONAL'
              ORDER BY timestamp_interaccion LIMIT p_limite FOR UPDATE SKIP LOCKED) v
        CROSS JOIN LATERAL seguimiento.fn_asignar_unidad_temporal(
            v.id_usuario, CASE WHEN v.fecha_corregida THEN v.fecha_creacion_origen ELSE v.timestamp_interaccion END) u
        WHERE u.r_estado_unidad <> 'PROVISIONAL'
    )
    UPDATE seguimiento.variables_sesion t
       SET id_unidad_temporal = o.r_id_unidad_temporal, estado_unidad = o.r_estado_unidad, en_pausa = o.r_en_pausa
      FROM objetivo o WHERE t.id_interaccion = o.id_interaccion AND t.indice_elemento = o.indice_elemento;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    r_tabla := 'variables_sesion'; r_actualizados := v_n; RETURN NEXT;

    WITH objetivo AS (
        SELECT e.id_entrada, u.*
        FROM (SELECT * FROM seguimiento.entradas_diario WHERE estado_unidad = 'PROVISIONAL' AND id_usuario IS NOT NULL
              ORDER BY fecha_hora_registro LIMIT p_limite FOR UPDATE SKIP LOCKED) e
        CROSS JOIN LATERAL seguimiento.fn_asignar_unidad_temporal(e.id_usuario, e.fecha_hora_registro) u
        WHERE u.r_estado_unidad <> 'PROVISIONAL'
    )
    UPDATE seguimiento.entradas_diario t
       SET id_unidad_temporal = o.r_id_unidad_temporal, estado_unidad = o.r_estado_unidad, en_pausa = o.r_en_pausa
      FROM objetivo o WHERE t.id_entrada = o.id_entrada;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    r_tabla := 'entradas_diario'; r_actualizados := v_n; RETURN NEXT;
END;
$$;

-- 11.2 Configuración (RF-79, RF-80)
CREATE FUNCTION seguimiento.fn_parametros_vigentes() RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT COALESCE(jsonb_object_agg(p.tipo_parametro::text, p.valor), '{}'::jsonb) FROM seguimiento.parametros p
$$;

CREATE FUNCTION seguimiento.fn_regla_vigente(p_indicador seguimiento.indicador_enum) RETURNS varchar
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT r.version_regla FROM seguimiento.reglas_calculo r WHERE r.indicador = p_indicador AND r.vigente
$$;

CREATE FUNCTION seguimiento.fn_actualizar_parametro(
    p_tipo text,
    p_valor_nuevo jsonb,
    p_valor_anterior_esperado jsonb,
    p_id_admin uuid
) RETURNS TABLE (
    r_tipo_parametro seguimiento.tipo_parametro_enum,
    r_valor jsonb,
    r_version integer,
    r_fecha_actualizacion timestamptz
)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_actual seguimiento.parametros%ROWTYPE;
BEGIN
    IF p_id_admin IS NULL OR NOT seguimiento.fn_es_rol_configurador(p_id_admin) THEN
        RAISE EXCEPTION 'No tiene permisos para configurar umbrales de seguimiento.' USING ERRCODE = 'SG403';
    END IF;
    SELECT * INTO v_actual FROM seguimiento.parametros WHERE tipo_parametro::text = p_tipo FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El tipo de umbral seleccionado no existe.' USING ERRCODE = 'SG404', DETAIL = format('tipo=%s', p_tipo);
    END IF;
    IF NOT COALESCE(seguimiento.fn_validar_valor_parametro(v_actual.tipo_parametro, p_valor_nuevo), false) THEN
        RAISE EXCEPTION 'El valor del umbral no es válido. Verifique el rango permitido.' USING ERRCODE = 'SG400';
    END IF;
    IF p_valor_anterior_esperado IS DISTINCT FROM v_actual.valor THEN
        RAISE EXCEPTION 'El valor del parámetro cambió; recargue y vuelva a intentarlo.' USING ERRCODE = 'SG409',
            DETAIL = format('version_vigente=%s', v_actual.version);
    END IF;
    RETURN QUERY
    UPDATE seguimiento.parametros
       SET valor = p_valor_nuevo, actualizado_por = p_id_admin
     WHERE tipo_parametro = v_actual.tipo_parametro
    RETURNING tipo_parametro, valor, version, fecha_actualizacion;
END;
$$;

-- 11.3 Alertas (RF-63, RF-68)
CREATE FUNCTION seguimiento.fn_registrar_episodio_craving(
    p_id_usuario uuid,
    p_origen seguimiento.origen_episodio_enum,
    p_id_registro_origen uuid,
    p_nivel_original numeric,
    p_fecha timestamptz
) RETURNS TABLE (r_id_alerta uuid)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_umbral numeric;
    v_sos numeric;
    v_nivel numeric;
    v_unidad record;
    v_id uuid;
BEGIN
    IF p_id_usuario IS NULL OR p_origen IS NULL OR p_id_registro_origen IS NULL OR p_fecha IS NULL THEN
        RAISE EXCEPTION 'EPISODIO_INVALIDO' USING ERRCODE = 'SG400', DETAIL = 'usuario, origen, registro y fecha son obligatorios';
    END IF;

    SELECT e.id_alerta INTO v_id FROM seguimiento.episodios_craving e WHERE e.id_registro_origen = p_id_registro_origen;
    IF FOUND THEN
        RETURN QUERY SELECT v_id; -- idempotente
        RETURN;
    END IF;

    SELECT (valor #>> '{}')::numeric INTO v_umbral FROM seguimiento.parametros WHERE tipo_parametro = 'CRAVING_ELEVADO';
    SELECT (valor #>> '{}')::numeric INTO v_sos FROM seguimiento.parametros WHERE tipo_parametro = 'NIVEL_CRAVING_SOS';

    IF p_origen = 'DIARIO' THEN
        IF p_nivel_original IS NULL OR p_nivel_original NOT BETWEEN 1 AND 5 THEN
            RAISE EXCEPTION 'NIVEL_INVALIDO' USING ERRCODE = 'SG400', DETAIL = 'el diario reporta de 1 a 5';
        END IF;
        v_nivel := p_nivel_original;
    ELSE
        IF p_nivel_original IS NOT NULL AND p_nivel_original NOT BETWEEN 0 AND 10 THEN
            RAISE EXCEPTION 'NIVEL_INVALIDO' USING ERRCODE = 'SG400', DETAIL = 'el chat reporta de 0 a 10';
        END IF;
        IF p_origen = 'CHAT' THEN
            IF p_nivel_original IS NULL THEN
                RAISE EXCEPTION 'NIVEL_INVALIDO' USING ERRCODE = 'SG400', DETAIL = 'el chat exige nivel';
            END IF;
            v_nivel := seguimiento.fn_normalizar_craving_chat(p_nivel_original);
        ELSE
            -- SOS: el nivel por defecto, o el deseo reportado si es mayor (RF-63 v2.1).
            v_nivel := GREATEST(v_sos, COALESCE(seguimiento.fn_normalizar_craving_chat(p_nivel_original), v_sos));
        END IF;
    END IF;

    IF p_origen <> 'SOS' AND v_nivel <= v_umbral THEN
        RETURN QUERY SELECT NULL::uuid;
        RETURN;
    END IF;

    SELECT * INTO v_unidad FROM seguimiento.fn_asignar_unidad_temporal(p_id_usuario, p_fecha);
    INSERT INTO seguimiento.episodios_craving (
        id_usuario, origen, id_registro_origen, nivel, nivel_original, umbral, fecha_episodio,
        id_unidad_temporal, estado_unidad, version_regla, parametros_usados, referencia_datos_fuente
    ) VALUES (
        p_id_usuario, p_origen, p_id_registro_origen, v_nivel, p_nivel_original,
        CASE WHEN p_origen = 'SOS' THEN NULL ELSE v_umbral END, p_fecha,
        v_unidad.r_id_unidad_temporal, v_unidad.r_estado_unidad,
        seguimiento.fn_regla_vigente('EPISODIOS_CRAVING'),
        jsonb_build_object('CRAVING_ELEVADO', v_umbral, 'NIVEL_CRAVING_SOS', v_sos),
        jsonb_build_object('origen', p_origen, 'id_registro_origen', p_id_registro_origen)
    )
    ON CONFLICT (id_registro_origen) DO NOTHING
    RETURNING id_alerta INTO v_id;

    IF v_id IS NULL THEN
        SELECT e.id_alerta INTO v_id FROM seguimiento.episodios_craving e WHERE e.id_registro_origen = p_id_registro_origen;
    END IF;
    RETURN QUERY SELECT v_id;
END;
$$;

CREATE FUNCTION seguimiento.fn_evaluar_inactividad(
    p_id_usuario uuid,
    p_fecha_evaluacion date,
    p_fecha_ultima_interaccion date,
    p_dias_pausa integer DEFAULT 0
) RETURNS TABLE (r_accion text, r_id_alerta uuid)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_umbral integer;
    v_dias integer;
    v_activa seguimiento.inactividad%ROWTYPE;
    v_unidad record;
    v_id uuid;
BEGIN
    IF p_id_usuario IS NULL OR p_fecha_evaluacion IS NULL OR p_fecha_ultima_interaccion IS NULL
       OR p_fecha_ultima_interaccion > p_fecha_evaluacion OR COALESCE(p_dias_pausa, 0) < 0 THEN
        RAISE EXCEPTION 'EVALUACION_INVALIDA' USING ERRCODE = 'SG400';
    END IF;
    SELECT (valor #>> '{}')::integer INTO v_umbral FROM seguimiento.parametros WHERE tipo_parametro = 'INACTIVIDAD';
    v_dias := GREATEST((p_fecha_evaluacion - p_fecha_ultima_interaccion) - COALESCE(p_dias_pausa, 0), 0);

    SELECT * INTO v_activa FROM seguimiento.inactividad
     WHERE id_usuario = p_id_usuario AND estado_senal = 'ACTIVA' FOR UPDATE;

    IF v_dias >= v_umbral THEN
        IF v_activa.id_alerta IS NULL THEN
            SELECT * INTO v_unidad FROM seguimiento.fn_asignar_unidad_temporal(p_id_usuario, now());
            INSERT INTO seguimiento.inactividad (
                id_usuario, dias_inactivo, fecha_ultima_interaccion, fecha_ultima_evaluacion, umbral_usado,
                id_unidad_temporal, estado_unidad, version_regla, parametros_usados, referencia_datos_fuente
            ) VALUES (
                p_id_usuario, v_dias, p_fecha_ultima_interaccion, p_fecha_evaluacion, v_umbral,
                v_unidad.r_id_unidad_temporal, v_unidad.r_estado_unidad, seguimiento.fn_regla_vigente('INACTIVIDAD'),
                jsonb_build_object('INACTIVIDAD', v_umbral),
                jsonb_build_object('fecha_evaluacion', p_fecha_evaluacion, 'fecha_ultima_interaccion', p_fecha_ultima_interaccion, 'dias_pausa', COALESCE(p_dias_pausa, 0))
            ) RETURNING id_alerta INTO v_id;
            RETURN QUERY SELECT 'CREACION'::text, v_id;
        ELSIF v_activa.dias_inactivo <> v_dias THEN
            UPDATE seguimiento.inactividad
               SET dias_inactivo = v_dias, fecha_ultima_evaluacion = p_fecha_evaluacion, timestamp_calculo = now(),
                   referencia_datos_fuente = jsonb_build_object('fecha_evaluacion', p_fecha_evaluacion, 'fecha_ultima_interaccion', p_fecha_ultima_interaccion, 'dias_pausa', COALESCE(p_dias_pausa, 0))
             WHERE id_alerta = v_activa.id_alerta;
            RETURN QUERY SELECT 'ACTUALIZACION'::text, v_activa.id_alerta;
        ELSE
            RETURN QUERY SELECT 'SIN_CAMBIO'::text, v_activa.id_alerta;
        END IF;
    ELSIF v_activa.id_alerta IS NOT NULL THEN
        UPDATE seguimiento.inactividad
           SET estado_senal = 'RESUELTA', fecha_resolucion = now(), fecha_ultima_evaluacion = p_fecha_evaluacion
         WHERE id_alerta = v_activa.id_alerta;
        RETURN QUERY SELECT 'RESOLUCION'::text, v_activa.id_alerta;
    ELSE
        RETURN QUERY SELECT 'SIN_CAMBIO'::text, NULL::uuid;
    END IF;
END;
$$;

-- Un evento de interacción (chat, SOS, diario o M-06) resuelve la señal activa.
CREATE FUNCTION seguimiento.fn_resolver_inactividad(p_id_usuario uuid, p_fecha_interaccion timestamptz)
RETURNS TABLE (r_id_alerta uuid)
LANGUAGE sql SET search_path = pg_catalog AS $$
    UPDATE seguimiento.inactividad
       SET estado_senal = 'RESUELTA', fecha_resolucion = GREATEST(p_fecha_interaccion, fecha_deteccion),
           fecha_ultima_evaluacion = GREATEST(fecha_ultima_evaluacion, seguimiento.fn_dia_local(p_fecha_interaccion))
     WHERE id_usuario = p_id_usuario AND estado_senal = 'ACTIVA'
       AND seguimiento.fn_dia_local(p_fecha_interaccion) > fecha_ultima_interaccion
    RETURNING id_alerta
$$;

-- 11.4 Recálculo (RF-56, RF-82)
CREATE FUNCTION seguimiento.fn_indicadores_por_evento(p_fuente seguimiento.fuente_evento_enum)
RETURNS TABLE (r_indicador seguimiento.indicador_enum, r_orden_ejecucion smallint)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT d.indicador, d.orden_ejecucion FROM seguimiento.dependencias_recalculo d
    WHERE d.fuente_evento = p_fuente ORDER BY d.orden_ejecucion
$$;

CREATE FUNCTION seguimiento.fn_encolar_recalculo(
    p_id_usuario uuid,
    p_fuente seguimiento.fuente_evento_enum,
    p_id_registro uuid DEFAULT NULL,
    p_ventana interval DEFAULT interval '2 seconds'
) RETURNS TABLE (r_id_trabajo uuid, r_fusionado boolean)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF p_id_usuario IS NULL OR p_fuente IS NULL OR p_fuente = 'DESCONOCIDA' OR p_ventana < interval '0' THEN
        RAISE EXCEPTION 'EVENTO_NO_RECONOCIDO' USING ERRCODE = 'SG400', DETAIL = format('fuente=%s', p_fuente);
    END IF;
    RETURN QUERY
    INSERT INTO seguimiento.cola_recalculo AS c (id_usuario, fuentes, ids_registro_origen, disponible_desde)
    VALUES (p_id_usuario, ARRAY[p_fuente], CASE WHEN p_id_registro IS NULL THEN '{}'::uuid[] ELSE ARRAY[p_id_registro] END,
            now() + COALESCE(p_ventana, interval '0'))
    ON CONFLICT (id_usuario) WHERE estado IN ('PENDIENTE', 'ERROR_REINTENTO') DO UPDATE
       SET fuentes = ARRAY(SELECT DISTINCT f FROM unnest(c.fuentes || EXCLUDED.fuentes) f ORDER BY f),
           ids_registro_origen = ARRAY(SELECT DISTINCT i FROM unnest(c.ids_registro_origen || EXCLUDED.ids_registro_origen) i ORDER BY i)
    RETURNING c.id_trabajo, (c.xmax::text <> '0');
END;
$$;

CREATE FUNCTION seguimiento.fn_reclamar_recalculos(p_limite integer DEFAULT 10)
RETURNS TABLE (
    r_id_trabajo uuid,
    r_id_usuario uuid,
    r_fuentes seguimiento.fuente_evento_enum[],
    r_ids_registro_origen uuid[],
    r_intentos integer
)
LANGUAGE sql SET search_path = pg_catalog AS $$
    WITH candidatos AS (
        SELECT c.id_trabajo
        FROM seguimiento.cola_recalculo c
        WHERE c.estado IN ('PENDIENTE', 'ERROR_REINTENTO')
          AND c.disponible_desde <= now()
          AND NOT EXISTS (
              SELECT 1 FROM seguimiento.cola_recalculo p
              WHERE p.id_usuario = c.id_usuario AND p.estado = 'EN_PROCESO')
        ORDER BY c.disponible_desde, c.id_trabajo
        LIMIT GREATEST(p_limite, 0)
        FOR UPDATE SKIP LOCKED
    )
    UPDATE seguimiento.cola_recalculo c
       SET estado = 'EN_PROCESO', reclamado_en = now(), intentos = c.intentos + 1
      FROM candidatos k
     WHERE c.id_trabajo = k.id_trabajo
    RETURNING c.id_trabajo, c.id_usuario, c.fuentes, c.ids_registro_origen, c.intentos
$$;

-- EXITOSO, o sin reintento: COMPLETADO. Con p_reintentar_en: ERROR_REINTENTO, o
-- se fusiona con el trabajo en espera del mismo usuario si ya existe uno.
CREATE FUNCTION seguimiento.fn_finalizar_recalculo(
    p_id_trabajo uuid,
    p_estado seguimiento.estado_recalculo_enum,
    p_error text DEFAULT NULL,
    p_reintentar_en interval DEFAULT NULL
) RETURNS TABLE (r_estado_trabajo seguimiento.estado_trabajo_enum, r_id_trabajo_vigente uuid)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_trabajo seguimiento.cola_recalculo%ROWTYPE;
    v_espera uuid;
BEGIN
    SELECT * INTO v_trabajo FROM seguimiento.cola_recalculo WHERE id_trabajo = p_id_trabajo FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'TRABAJO_NO_ENCONTRADO' USING ERRCODE = 'SG404';
    END IF;
    IF v_trabajo.estado <> 'EN_PROCESO' THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422', DETAIL = format('estado=%s', v_trabajo.estado);
    END IF;

    IF p_estado = 'EXITOSO' OR p_reintentar_en IS NULL THEN
        UPDATE seguimiento.cola_recalculo
           SET estado = 'COMPLETADO', ultimo_error = left(p_error, 1000)
         WHERE id_trabajo = p_id_trabajo;
        RETURN QUERY SELECT 'COMPLETADO'::seguimiento.estado_trabajo_enum, p_id_trabajo;
        RETURN;
    END IF;

    SELECT id_trabajo INTO v_espera FROM seguimiento.cola_recalculo
     WHERE id_usuario = v_trabajo.id_usuario AND estado IN ('PENDIENTE', 'ERROR_REINTENTO') FOR UPDATE;
    IF FOUND THEN
        UPDATE seguimiento.cola_recalculo c
           SET fuentes = ARRAY(SELECT DISTINCT f FROM unnest(c.fuentes || v_trabajo.fuentes) f ORDER BY f),
               ids_registro_origen = ARRAY(SELECT DISTINCT i FROM unnest(c.ids_registro_origen || v_trabajo.ids_registro_origen) i ORDER BY i),
               intentos = GREATEST(c.intentos, v_trabajo.intentos),
               ultimo_error = left(p_error, 1000)
         WHERE c.id_trabajo = v_espera;
        DELETE FROM seguimiento.cola_recalculo WHERE id_trabajo = p_id_trabajo;
        RETURN QUERY SELECT 'ERROR_REINTENTO'::seguimiento.estado_trabajo_enum, v_espera;
        RETURN;
    END IF;

    UPDATE seguimiento.cola_recalculo
       SET estado = 'ERROR_REINTENTO', ultimo_error = left(p_error, 1000), disponible_desde = now() + p_reintentar_en
     WHERE id_trabajo = p_id_trabajo;
    RETURN QUERY SELECT 'ERROR_REINTENTO'::seguimiento.estado_trabajo_enum, p_id_trabajo;
END;
$$;

CREATE FUNCTION seguimiento.fn_marcar_indicadores(
    p_id_usuario uuid,
    p_indicadores seguimiento.indicador_enum[],
    p_estado seguimiento.estado_indicador_enum,
    p_error text DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_n integer;
BEGIN
    IF p_estado = 'ERROR_CALCULO' AND p_error IS NULL THEN
        RAISE EXCEPTION 'ERROR_REQUERIDO' USING ERRCODE = 'SG400';
    END IF;
    INSERT INTO seguimiento.estado_indicadores AS e (
        id_usuario, indicador, estado, fecha_ultimo_calculo_exitoso, fecha_ultimo_intento, ultimo_error, version_regla
    )
    SELECT p_id_usuario, i, p_estado,
           CASE WHEN p_estado = 'ACTUALIZADO' THEN now() END, now(),
           CASE WHEN p_estado = 'ERROR_CALCULO' THEN left(p_error, 1000) END,
           CASE WHEN p_estado = 'ACTUALIZADO' THEN seguimiento.fn_regla_vigente(i) END
    FROM (SELECT DISTINCT unnest(p_indicadores) AS i) x
    ON CONFLICT (id_usuario, indicador) DO UPDATE
       SET estado = EXCLUDED.estado,
           fecha_ultimo_intento = EXCLUDED.fecha_ultimo_intento,
           fecha_ultimo_calculo_exitoso = COALESCE(EXCLUDED.fecha_ultimo_calculo_exitoso, e.fecha_ultimo_calculo_exitoso),
           ultimo_error = CASE WHEN EXCLUDED.estado = 'ACTUALIZADO' THEN NULL ELSE COALESCE(EXCLUDED.ultimo_error, e.ultimo_error) END,
           version_regla = COALESCE(EXCLUDED.version_regla, e.version_regla);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RETURN v_n;
END;
$$;

CREATE FUNCTION seguimiento.fn_registrar_bitacora(
    p_tipo_proceso seguimiento.tipo_proceso_enum,
    p_id_usuario uuid,
    p_fuente seguimiento.fuente_evento_enum,
    p_id_evento_origen uuid,
    p_indicadores_procesados jsonb,
    p_estado seguimiento.estado_recalculo_enum,
    p_duracion_ms integer,
    p_detalle_error text DEFAULT NULL,
    p_revision_tecnica boolean DEFAULT false
) RETURNS bigint
LANGUAGE sql SET search_path = pg_catalog AS $$
    INSERT INTO seguimiento.bitacora_recalculo (
        tipo_proceso, id_usuario, fuente, id_evento_origen, indicadores_procesados, estado, duracion_ms,
        detalle_error, revision_tecnica
    ) VALUES (
        p_tipo_proceso, p_id_usuario, p_fuente, p_id_evento_origen, COALESCE(p_indicadores_procesados, '[]'::jsonb),
        p_estado, COALESCE(p_duracion_ms, 0), left(p_detalle_error, 1000), COALESCE(p_revision_tecnica, false)
    ) RETURNING id_bitacora
$$;

-- 11.5 Proceso programado (RF-75)
CREATE FUNCTION seguimiento.fn_iniciar_ejecucion_programada(p_fecha date) RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_id uuid;
BEGIN
    INSERT INTO seguimiento.ejecuciones_programadas (fecha_ejecucion) VALUES (p_fecha) RETURNING id_ejecucion INTO v_id;
    RETURN v_id;
EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'EJECUCION_EN_CURSO' USING ERRCODE = 'SG409', DETAIL = 'ya hay una ejecución programada en curso';
END;
$$;

CREATE FUNCTION seguimiento.fn_registrar_usuario_procesado(
    p_id_ejecucion uuid,
    p_id_usuario uuid,
    p_fecha date,
    p_resultado seguimiento.estado_recalculo_enum,
    p_error text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_previo seguimiento.estado_recalculo_enum;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM seguimiento.ejecuciones_programadas WHERE id_ejecucion = p_id_ejecucion AND estado = 'EN_CURSO') THEN
        RAISE EXCEPTION 'EJECUCION_NO_EN_CURSO' USING ERRCODE = 'SG422';
    END IF;
    SELECT resultado INTO v_previo FROM seguimiento.ejecuciones_usuario
     WHERE id_usuario = p_id_usuario AND fecha_ejecucion = p_fecha FOR UPDATE;
    IF v_previo = 'EXITOSO' THEN
        UPDATE seguimiento.ejecuciones_programadas SET usuarios_omitidos = usuarios_omitidos + 1 WHERE id_ejecucion = p_id_ejecucion;
        RETURN false; -- ya procesado con éxito ese día: idempotente
    END IF;
    INSERT INTO seguimiento.ejecuciones_usuario AS u (id_usuario, fecha_ejecucion, id_ejecucion, resultado, detalle_error, ultima_ejecucion_exitosa)
    VALUES (p_id_usuario, p_fecha, p_id_ejecucion, p_resultado, left(p_error, 1000), CASE WHEN p_resultado = 'EXITOSO' THEN now() END)
    ON CONFLICT (id_usuario, fecha_ejecucion) DO UPDATE
       SET id_ejecucion = EXCLUDED.id_ejecucion, resultado = EXCLUDED.resultado, detalle_error = EXCLUDED.detalle_error,
           ultima_ejecucion_exitosa = COALESCE(EXCLUDED.ultima_ejecucion_exitosa, u.ultima_ejecucion_exitosa),
           fecha_registro = now();
    UPDATE seguimiento.ejecuciones_programadas
       SET usuarios_procesados = usuarios_procesados + CASE WHEN p_resultado = 'FALLIDO' THEN 0 ELSE 1 END,
           usuarios_fallidos = usuarios_fallidos + CASE WHEN p_resultado = 'FALLIDO' THEN 1 ELSE 0 END,
           fallos = CASE WHEN p_resultado = 'EXITOSO' THEN fallos
                         ELSE fallos || jsonb_build_array(jsonb_build_object('id_usuario', p_id_usuario, 'resultado', p_resultado, 'error', left(p_error, 1000)))
                    END
     WHERE id_ejecucion = p_id_ejecucion;
    RETURN true;
END;
$$;

CREATE FUNCTION seguimiento.fn_finalizar_ejecucion_programada(
    p_id_ejecucion uuid,
    p_estado seguimiento.estado_ejecucion_enum,
    p_contadores jsonb DEFAULT '{}'
) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF p_estado = 'EN_CURSO' THEN
        RAISE EXCEPTION 'TRANSICION_INVALIDA' USING ERRCODE = 'SG422', DETAIL = 'el estado final es COMPLETADA o FALLIDA';
    END IF;
    UPDATE seguimiento.ejecuciones_programadas
       SET estado = p_estado, fecha_fin = now(),
           sesiones_abandonadas_consolidadas = COALESCE((p_contadores ->> 'sesiones_abandonadas_consolidadas')::int, sesiones_abandonadas_consolidadas),
           unidades_cerradas = COALESCE((p_contadores ->> 'unidades_cerradas')::int, unidades_cerradas),
           registros_retroetiquetados = COALESCE((p_contadores ->> 'registros_retroetiquetados')::int, registros_retroetiquetados)
     WHERE id_ejecucion = p_id_ejecucion AND estado = 'EN_CURSO';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'EJECUCION_NO_EN_CURSO' USING ERRCODE = 'SG422';
    END IF;
END;
$$;

-- Unidades ya terminadas para el usuario y aún sin cierre, en orden cronológico.
CREATE FUNCTION seguimiento.fn_unidades_pendientes_cierre(p_id_usuario uuid, p_ts timestamptz DEFAULT now())
RETURNS TABLE (r_id_unidad_temporal uuid, r_orden_unidad integer)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
    v_ubic record;
BEGIN
    BEGIN
        SELECT u.id_cronograma, u.orden_unidad, u.cronograma_finalizado INTO v_ubic
          FROM cronograma.fn_ubicacion_temporal_usuario(p_id_usuario, p_ts) u;
    EXCEPTION WHEN raise_exception THEN
        RETURN; -- sin cronograma: nada que cerrar
    END;
    IF v_ubic.id_cronograma IS NULL OR (v_ubic.orden_unidad IS NULL AND NOT v_ubic.cronograma_finalizado) THEN
        RETURN;
    END IF;
    RETURN QUERY
    SELECT ut.id_unidad_temporal, ut.orden_unidad
    FROM cronograma.unidades_temporales ut
    WHERE ut.id_cronograma = v_ubic.id_cronograma
      AND (v_ubic.cronograma_finalizado OR ut.orden_unidad < v_ubic.orden_unidad)
      AND NOT EXISTS (
          SELECT 1 FROM seguimiento.cierres_unidad c
          WHERE c.id_usuario = p_id_usuario AND c.id_unidad_temporal = ut.id_unidad_temporal)
    ORDER BY ut.orden_unidad;
END;
$$;

CREATE FUNCTION seguimiento.fn_registrar_cierre_unidad(
    p_id_usuario uuid,
    p_id_unidad_temporal uuid,
    p_racha_al_cierre integer,
    p_id_ejecucion uuid DEFAULT NULL,
    p_fecha_cierre timestamptz DEFAULT now()
) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_n integer;
BEGIN
    INSERT INTO seguimiento.cierres_unidad (id_usuario, id_unidad_temporal, orden_unidad, fecha_cierre, racha_al_cierre, id_ejecucion)
    SELECT p_id_usuario, ut.id_unidad_temporal, ut.orden_unidad, p_fecha_cierre, COALESCE(p_racha_al_cierre, 0), p_id_ejecucion
    FROM cronograma.unidades_temporales ut WHERE ut.id_unidad_temporal = p_id_unidad_temporal
    ON CONFLICT (id_usuario, id_unidad_temporal) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n = 0 AND NOT EXISTS (SELECT 1 FROM cronograma.unidades_temporales WHERE id_unidad_temporal = p_id_unidad_temporal) THEN
        RAISE EXCEPTION 'UNIDAD_NO_ENCONTRADA' USING ERRCODE = 'SG404';
    END IF;
    RETURN v_n = 1;
END;
$$;

-- 11.6 Lectura (RF-71, RF-73, RF-76, RF-77, RF-78)
CREATE VIEW seguimiento.v_alertas WITH (security_invoker = true) AS
SELECT e.id_alerta, e.id_usuario, e.tipo_alerta, 'RF-63'::varchar(5) AS fuente_rf, e.origen::text AS origen,
       e.fecha_episodio AS fecha_alerta, e.nivel, NULL::integer AS dias_inactivo,
       NULL::seguimiento.estado_senal_enum AS estado_senal, e.id_unidad_temporal,
       EXISTS (SELECT 1 FROM administrativo.alertas_gestion_admin g WHERE g.id_alerta_externo = e.id_alerta) AS atendida
FROM seguimiento.episodios_craving e
UNION ALL
SELECT i.id_alerta, i.id_usuario, i.tipo_alerta, 'RF-68', NULL, i.fecha_deteccion, NULL, i.dias_inactivo,
       i.estado_senal, i.id_unidad_temporal,
       EXISTS (SELECT 1 FROM administrativo.alertas_gestion_admin g WHERE g.id_alerta_externo = i.id_alerta)
FROM seguimiento.inactividad i;
COMMENT ON VIEW seguimiento.v_alertas IS 'RF-77: alertas de M-05 (episodios de craving RF-63 e inactividad RF-68) con su atención en M-08.';

CREATE VIEW seguimiento.v_historial_progreso WITH (security_invoker = true) AS
SELECT c.id_usuario, c.id_unidad_temporal, c.orden_unidad, ut.nombre_unidad, c.fecha_cierre,
       p.puntaje, n.nivel, t.tendencia AS tendencia_consumo, a.indice AS adherencia_global,
       cu.promedio AS craving_promedio, c.racha_al_cierre,
       COALESCE((
           SELECT jsonb_agg(jsonb_build_object('id_alerta', va.id_alerta, 'tipo', va.tipo_alerta, 'fecha', va.fecha_alerta)
                            ORDER BY va.fecha_alerta)
           FROM seguimiento.v_alertas va
           WHERE va.id_usuario = c.id_usuario AND va.id_unidad_temporal = c.id_unidad_temporal
       ), '[]'::jsonb) AS alertas
FROM seguimiento.cierres_unidad c
JOIN cronograma.unidades_temporales ut ON ut.id_unidad_temporal = c.id_unidad_temporal
LEFT JOIN seguimiento.puntajes_progreso p ON p.id_usuario = c.id_usuario AND p.id_unidad_temporal = c.id_unidad_temporal
LEFT JOIN seguimiento.niveles_progreso n ON n.id_usuario = c.id_usuario AND n.id_unidad_temporal = c.id_unidad_temporal
LEFT JOIN seguimiento.tendencias_consumo t ON t.id_usuario = c.id_usuario AND t.id_unidad_temporal = c.id_unidad_temporal AND t.tipo_valor = 'DEFINITIVO'
LEFT JOIN seguimiento.adherencia_global a ON a.id_usuario = c.id_usuario AND a.id_unidad_temporal = c.id_unidad_temporal AND a.tipo_valor = 'DEFINITIVO'
LEFT JOIN seguimiento.craving_unidad cu ON cu.id_usuario = c.id_usuario AND cu.id_unidad_temporal = c.id_unidad_temporal;
COMMENT ON VIEW seguimiento.v_historial_progreso IS 'RF-71: historial por unidad cerrada (puntaje, nivel, tendencia y adherencia definitivas, craving, racha y alertas).';

-- RF-73: un registro por indicador con su estado y el valor vigente.
CREATE FUNCTION seguimiento.fn_resumen_indicadores(p_id_usuario uuid)
RETURNS TABLE (
    r_indicador seguimiento.indicador_enum,
    r_estado seguimiento.estado_indicador_enum,
    r_fecha_ultimo_calculo_exitoso timestamptz,
    r_valor jsonb
)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT ci.indicador, COALESCE(ei.estado, 'DESACTUALIZADO'), ei.fecha_ultimo_calculo_exitoso,
        CASE ci.indicador
            WHEN 'FRECUENCIA_CONSUMO' THEN (SELECT to_jsonb(x) FROM seguimiento.frecuencias_unidad x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            WHEN 'TENDENCIA_CONSUMO' THEN (SELECT to_jsonb(x) FROM seguimiento.tendencias_consumo x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            WHEN 'RACHA' THEN (SELECT to_jsonb(x) FROM seguimiento.rachas x WHERE x.id_usuario = p_id_usuario)
            WHEN 'PATRONES_CRAVING' THEN (SELECT to_jsonb(x) FROM seguimiento.patrones_craving x WHERE x.id_usuario = p_id_usuario)
            WHEN 'DISTRIBUCION_EMOCIONAL' THEN (SELECT to_jsonb(x) FROM seguimiento.distribuciones_emocionales x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            WHEN 'CRAVING_UNIDAD' THEN (SELECT to_jsonb(x) FROM seguimiento.craving_unidad x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            WHEN 'EPISODIOS_CRAVING' THEN (SELECT jsonb_build_object('total', count(*), 'ultimo', max(x.fecha_episodio)) FROM seguimiento.episodios_craving x WHERE x.id_usuario = p_id_usuario)
            WHEN 'ASOCIACION_EMOCION_CRAVING' THEN (SELECT to_jsonb(x) FROM seguimiento.asociaciones_emocion_craving x WHERE x.id_usuario = p_id_usuario)
            WHEN 'ADHERENCIA_SESIONES' THEN (SELECT to_jsonb(x) FROM seguimiento.adherencia_sesiones x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            WHEN 'USO_DIARIO' THEN (SELECT to_jsonb(x) FROM seguimiento.uso_diario x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            WHEN 'ADHERENCIA_GLOBAL' THEN (SELECT to_jsonb(x) FROM seguimiento.adherencia_global x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            WHEN 'INACTIVIDAD' THEN (SELECT to_jsonb(x) FROM seguimiento.inactividad x WHERE x.id_usuario = p_id_usuario ORDER BY x.fecha_deteccion DESC LIMIT 1)
            WHEN 'PUNTAJE_PROGRESO' THEN (SELECT to_jsonb(x) FROM seguimiento.puntajes_progreso x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            WHEN 'NIVEL_PROGRESO' THEN (SELECT to_jsonb(x) FROM seguimiento.niveles_progreso x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            WHEN 'LOGROS' THEN (SELECT COALESCE(jsonb_agg(x.codigo_logro ORDER BY x.fecha_cumplimiento), '[]'::jsonb) FROM seguimiento.hitos_logro x WHERE x.id_usuario = p_id_usuario)
            WHEN 'RETROALIMENTACION' THEN (SELECT to_jsonb(x) FROM seguimiento.retroalimentaciones x WHERE x.id_usuario = p_id_usuario ORDER BY x.timestamp_calculo DESC LIMIT 1)
            ELSE NULL
        END
    FROM seguimiento.catalogo_indicadores ci
    LEFT JOIN seguimiento.estado_indicadores ei ON ei.id_usuario = p_id_usuario AND ei.indicador = ci.indicador
    WHERE ci.indicador <> 'VISTA_COHORTE'
    ORDER BY ci.rf
$$;

-- RF-76: serie por unidad de un indicador que se calcula por unidad.
CREATE FUNCTION seguimiento.fn_metricas_historicas(p_id_usuario uuid, p_indicador seguimiento.indicador_enum)
RETURNS TABLE (r_id_unidad_temporal uuid, r_orden_unidad integer, r_valor jsonb, r_timestamp_calculo timestamptz)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
BEGIN
    IF p_indicador NOT IN ('FRECUENCIA_CONSUMO', 'TENDENCIA_CONSUMO', 'CRAVING_UNIDAD', 'ADHERENCIA_SESIONES',
                           'USO_DIARIO', 'ADHERENCIA_GLOBAL', 'PUNTAJE_PROGRESO', 'NIVEL_PROGRESO') THEN
        RAISE EXCEPTION 'INDICADOR_SIN_HISTORICO' USING ERRCODE = 'SG400', DETAIL = format('indicador=%s', p_indicador);
    END IF;
    RETURN QUERY
    SELECT h.id_unidad_temporal, ut.orden_unidad, h.valor, h.ts
    FROM (
        SELECT x.id_unidad_temporal, to_jsonb(x) AS valor, x.timestamp_calculo AS ts FROM seguimiento.frecuencias_unidad x WHERE p_indicador = 'FRECUENCIA_CONSUMO' AND x.id_usuario = p_id_usuario
        UNION ALL SELECT x.id_unidad_temporal, to_jsonb(x), x.timestamp_calculo FROM seguimiento.tendencias_consumo x WHERE p_indicador = 'TENDENCIA_CONSUMO' AND x.id_usuario = p_id_usuario
        UNION ALL SELECT x.id_unidad_temporal, to_jsonb(x), x.timestamp_calculo FROM seguimiento.craving_unidad x WHERE p_indicador = 'CRAVING_UNIDAD' AND x.id_usuario = p_id_usuario
        UNION ALL SELECT x.id_unidad_temporal, to_jsonb(x), x.timestamp_calculo FROM seguimiento.adherencia_sesiones x WHERE p_indicador = 'ADHERENCIA_SESIONES' AND x.id_usuario = p_id_usuario
        UNION ALL SELECT x.id_unidad_temporal, to_jsonb(x), x.timestamp_calculo FROM seguimiento.uso_diario x WHERE p_indicador = 'USO_DIARIO' AND x.id_usuario = p_id_usuario
        UNION ALL SELECT x.id_unidad_temporal, to_jsonb(x), x.timestamp_calculo FROM seguimiento.adherencia_global x WHERE p_indicador = 'ADHERENCIA_GLOBAL' AND x.id_usuario = p_id_usuario
        UNION ALL SELECT x.id_unidad_temporal, to_jsonb(x), x.timestamp_calculo FROM seguimiento.puntajes_progreso x WHERE p_indicador = 'PUNTAJE_PROGRESO' AND x.id_usuario = p_id_usuario
        UNION ALL SELECT x.id_unidad_temporal, to_jsonb(x), x.timestamp_calculo FROM seguimiento.niveles_progreso x WHERE p_indicador = 'NIVEL_PROGRESO' AND x.id_usuario = p_id_usuario
    ) h
    JOIN cronograma.unidades_temporales ut ON ut.id_unidad_temporal = h.id_unidad_temporal
    ORDER BY ut.orden_unidad;
END;
$$;

-- RF-77: el personal consulta por codigo_participante; nunca se expone PII.
CREATE FUNCTION seguimiento.fn_resolver_participante(p_codigo text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
    v_id uuid;
BEGIN
    SELECT s.id_usuario INTO v_id FROM administrativo.seudonimos_participante s WHERE s.codigo_participante = p_codigo;
    IF v_id IS NULL THEN
        RAISE EXCEPTION 'PARTICIPANTE_NO_ENCONTRADO' USING ERRCODE = 'SG404', DETAIL = format('codigo=%s', p_codigo);
    END IF;
    RETURN v_id;
END;
$$;

CREATE FUNCTION seguimiento.fn_indicadores_lote(p_codigos text[])
RETURNS TABLE (
    r_codigo_participante varchar,
    r_racha_activa integer,
    r_estado_racha seguimiento.estado_racha_enum,
    r_nivel seguimiento.nivel_progreso_enum,
    r_puntaje numeric,
    r_adherencia_global numeric,
    r_tendencia_consumo seguimiento.tendencia_enum,
    r_alertas_activas integer,
    r_ultima_actualizacion timestamptz
)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT s.codigo_participante, r.racha_activa, r.estado_racha, n.nivel, n.puntaje, a.indice, t.tendencia,
           (SELECT count(*)::int FROM seguimiento.v_alertas va
             WHERE va.id_usuario = s.id_usuario AND NOT va.atendida AND va.estado_senal IS DISTINCT FROM 'RESUELTA'),
           (SELECT max(ei.fecha_ultimo_calculo_exitoso) FROM seguimiento.estado_indicadores ei WHERE ei.id_usuario = s.id_usuario)
    FROM administrativo.seudonimos_participante s
    LEFT JOIN seguimiento.rachas r ON r.id_usuario = s.id_usuario
    LEFT JOIN LATERAL (
        SELECT np.nivel, np.puntaje FROM seguimiento.niveles_progreso np
        JOIN cronograma.unidades_temporales ut ON ut.id_unidad_temporal = np.id_unidad_temporal
        WHERE np.id_usuario = s.id_usuario ORDER BY ut.orden_unidad DESC LIMIT 1) n ON true
    LEFT JOIN LATERAL (
        SELECT ag.indice FROM seguimiento.adherencia_global ag WHERE ag.id_usuario = s.id_usuario
        ORDER BY ag.timestamp_calculo DESC LIMIT 1) a ON true
    LEFT JOIN LATERAL (
        SELECT tc.tendencia FROM seguimiento.tendencias_consumo tc WHERE tc.id_usuario = s.id_usuario
        ORDER BY tc.timestamp_calculo DESC LIMIT 1) t ON true
    WHERE s.codigo_participante = ANY (p_codigos)
$$;

CREATE FUNCTION seguimiento.fn_perfil_participante(p_codigo text)
RETURNS TABLE (
    r_codigo_participante varchar,
    r_racha_activa integer,
    r_estado_racha seguimiento.estado_racha_enum,
    r_nivel seguimiento.nivel_progreso_enum,
    r_puntaje numeric,
    r_adherencia_global numeric,
    r_tendencia_consumo seguimiento.tendencia_enum,
    r_alertas_activas integer,
    r_ultima_actualizacion timestamptz
)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
BEGIN
    PERFORM seguimiento.fn_resolver_participante(p_codigo);
    RETURN QUERY SELECT * FROM seguimiento.fn_indicadores_lote(ARRAY[p_codigo]);
END;
$$;

CREATE FUNCTION seguimiento.fn_alertas_participante(p_codigo text, p_offset integer DEFAULT 0, p_limite integer DEFAULT 20)
RETURNS TABLE (
    r_id_alerta uuid,
    r_tipo_alerta administrativo.tipo_alerta_enum,
    r_fuente_rf varchar,
    r_origen text,
    r_fecha_alerta timestamptz,
    r_nivel numeric,
    r_dias_inactivo integer,
    r_estado_senal seguimiento.estado_senal_enum,
    r_atendida boolean,
    r_total bigint
)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
    v_id uuid := seguimiento.fn_resolver_participante(p_codigo);
BEGIN
    IF p_offset < 0 OR p_limite <= 0 OR p_limite > 100 THEN
        RAISE EXCEPTION 'PAGINACION_INVALIDA' USING ERRCODE = 'SG400';
    END IF;
    RETURN QUERY
    SELECT va.id_alerta, va.tipo_alerta, va.fuente_rf, va.origen, va.fecha_alerta, va.nivel, va.dias_inactivo,
           va.estado_senal, va.atendida, count(*) OVER ()
    FROM seguimiento.v_alertas va
    WHERE va.id_usuario = v_id
    ORDER BY va.fecha_alerta DESC, va.id_alerta
    OFFSET p_offset LIMIT p_limite;
END;
$$;

CREATE FUNCTION seguimiento.fn_buscar_alerta(p_id_alerta uuid)
RETURNS TABLE (
    r_id_alerta uuid,
    r_codigo_participante varchar,
    r_tipo_alerta administrativo.tipo_alerta_enum,
    r_fuente_rf varchar,
    r_origen text,
    r_fecha_alerta timestamptz,
    r_nivel numeric,
    r_dias_inactivo integer,
    r_estado_senal seguimiento.estado_senal_enum,
    r_atendida boolean
)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
BEGIN
    RETURN QUERY
    SELECT va.id_alerta, s.codigo_participante, va.tipo_alerta, va.fuente_rf, va.origen, va.fecha_alerta, va.nivel,
           va.dias_inactivo, va.estado_senal, va.atendida
    FROM seguimiento.v_alertas va
    JOIN administrativo.seudonimos_participante s ON s.id_usuario = va.id_usuario
    WHERE va.id_alerta = p_id_alerta;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'ALERTA_NO_ENCONTRADA' USING ERRCODE = 'SG404';
    END IF;
END;
$$;

CREATE FUNCTION seguimiento.fn_alertas_activas_lote(p_codigos text[])
RETURNS TABLE (r_codigo_participante varchar, r_craving_pendientes integer, r_inactividad_activa boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT s.codigo_participante,
           count(va.id_alerta) FILTER (WHERE va.tipo_alerta = 'CRAVING_ELEVADO' AND NOT va.atendida)::int,
           COALESCE(bool_or(va.tipo_alerta = 'INACTIVIDAD' AND va.estado_senal = 'ACTIVA'), false)
    FROM administrativo.seudonimos_participante s
    LEFT JOIN seguimiento.v_alertas va ON va.id_usuario = s.id_usuario
    WHERE s.codigo_participante = ANY (p_codigos)
    GROUP BY s.codigo_participante
$$;

CREATE FUNCTION seguimiento.fn_historial_cuantitativo(p_codigo text)
RETURNS TABLE (
    r_id_unidad_temporal uuid,
    r_orden_unidad integer,
    r_nombre_unidad varchar,
    r_fecha_cierre timestamptz,
    r_puntaje numeric,
    r_nivel seguimiento.nivel_progreso_enum,
    r_tendencia_consumo seguimiento.tendencia_enum,
    r_adherencia_global numeric,
    r_craving_promedio numeric,
    r_racha_al_cierre integer,
    r_alertas jsonb
)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
    v_id uuid := seguimiento.fn_resolver_participante(p_codigo);
BEGIN
    RETURN QUERY
    SELECT h.id_unidad_temporal, h.orden_unidad, h.nombre_unidad, h.fecha_cierre, h.puntaje, h.nivel,
           h.tendencia_consumo, h.adherencia_global, h.craving_promedio, h.racha_al_cierre, h.alertas
    FROM seguimiento.v_historial_progreso h
    WHERE h.id_usuario = v_id
    ORDER BY h.orden_unidad;
END;
$$;

-- RF-78: recalcula el snapshot de todas las cohortes desde las tablas persistidas.
CREATE FUNCTION seguimiento.fn_actualizar_vista_cohorte() RETURNS integer
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    v_n integer;
BEGIN
    DELETE FROM seguimiento.vista_cohorte;

    WITH miembros AS (
        SELECT cp.id_cohorte, cp.id_usuario,
               (SELECT sc.modalidad FROM seguimiento.sesiones_chat sc
                 WHERE sc.id_usuario = cp.id_usuario AND sc.tipo_sesion = 'REGULAR'
                 ORDER BY sc.fecha_inicio DESC LIMIT 1) AS modalidad
        FROM administrativo.cohorte_participantes cp
        WHERE cp.estado = 'ACTIVO'
    ),
    actual AS (
        SELECT m.*,
               (SELECT np.nivel FROM seguimiento.niveles_progreso np
                  JOIN cronograma.unidades_temporales ut ON ut.id_unidad_temporal = np.id_unidad_temporal
                 WHERE np.id_usuario = m.id_usuario ORDER BY ut.orden_unidad DESC LIMIT 1) AS nivel,
               (SELECT ag.indice FROM seguimiento.adherencia_global ag
                 WHERE ag.id_usuario = m.id_usuario ORDER BY ag.timestamp_calculo DESC LIMIT 1) AS adherencia
        FROM miembros m
    ),
    segmentos AS (
        SELECT a.id_cohorte, s.modalidad, a.id_usuario, a.nivel, a.adherencia
        FROM actual a
        CROSS JOIN LATERAL (VALUES (NULL::chat.modalidad_enum), (a.modalidad)) AS s(modalidad)
        WHERE s.modalidad IS NULL OR a.modalidad IS NOT NULL
    )
    INSERT INTO seguimiento.vista_cohorte (
        id_cohorte, id_unidad_temporal, modalidad, total_participantes, distribucion_niveles, adherencia_promedio,
        alertas_pendientes, version_regla, parametros_usados, referencia_datos_fuente
    )
    SELECT g.id_cohorte, NULL, g.modalidad, count(*)::int,
           COALESCE((SELECT jsonb_object_agg(z.nivel, z.n) FROM (
                SELECT s2.nivel::text AS nivel, count(*) AS n FROM segmentos s2
                 WHERE s2.id_cohorte = g.id_cohorte AND s2.modalidad IS NOT DISTINCT FROM g.modalidad AND s2.nivel IS NOT NULL
                 GROUP BY s2.nivel) z), '{}'::jsonb),
           round(avg(g.adherencia), 1),
           COALESCE((SELECT jsonb_object_agg(z.tipo, z.n) FROM (
                SELECT va.tipo_alerta::text AS tipo, count(*) AS n
                  FROM seguimiento.v_alertas va
                  JOIN segmentos s3 ON s3.id_usuario = va.id_usuario
                 WHERE s3.id_cohorte = g.id_cohorte AND s3.modalidad IS NOT DISTINCT FROM g.modalidad
                   AND NOT va.atendida AND va.estado_senal IS DISTINCT FROM 'RESUELTA'
                 GROUP BY va.tipo_alerta) z), '{}'::jsonb),
           seguimiento.fn_regla_vigente('VISTA_COHORTE'),
           '{}'::jsonb,
           jsonb_build_object('participantes', count(*))
    FROM segmentos g
    GROUP BY g.id_cohorte, g.modalidad;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RETURN v_n;
END;
$$;

-- -----------------------------------------------------------------------------
-- 12. Permisos
-- -----------------------------------------------------------------------------
REVOKE ALL ON SCHEMA seguimiento FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA seguimiento FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA seguimiento FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA seguimiento FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION seguimiento.fn_propagar_anonimizacion_diario() FROM PUBLIC;

DO $$
DECLARE
    v_rol text;
BEGIN
    FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
            EXECUTE format('REVOKE ALL ON SCHEMA seguimiento FROM %I', v_rol);
            EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA seguimiento FROM %I', v_rol);
            EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA seguimiento FROM %I', v_rol);
            EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA seguimiento FROM %I', v_rol);
        END IF;
    END LOOP;

    FOREACH v_rol IN ARRAY ARRAY['dev_backend', 'brisa_rw'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = v_rol) THEN
            EXECUTE format('GRANT USAGE ON SCHEMA seguimiento TO %I', v_rol);
            EXECUTE format('GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA seguimiento TO %I', v_rol);
            EXECUTE format('GRANT USAGE ON ALL SEQUENCES IN SCHEMA seguimiento TO %I', v_rol);
            EXECUTE format('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA seguimiento TO %I', v_rol);
            -- UPDATE solo en columnas mutables; DELETE solo en la cola y el snapshot de cohorte.
            EXECUTE format('GRANT UPDATE (valor, actualizado_por) ON seguimiento.parametros TO %I', v_rol);
            EXECUTE format('GRANT UPDATE (vigente) ON seguimiento.reglas_calculo, seguimiento.plantillas_retroalimentacion TO %I', v_rol);
            EXECUTE format('GRANT UPDATE (activo) ON seguimiento.catalogo_logros TO %I', v_rol);
            EXECUTE format('GRANT UPDATE (consumida_en) ON seguimiento.senales_racha TO %I', v_rol);
            EXECUTE format('GRANT UPDATE (estado_cierre, origen, fecha_fin, total_variables, id_unidad_temporal, estado_unidad, en_pausa) ON seguimiento.sesiones_chat TO %I', v_rol);
            EXECUTE format('GRANT UPDATE (id_unidad_temporal, estado_unidad, en_pausa) ON seguimiento.variables_sesion, seguimiento.entradas_diario TO %I', v_rol);
            EXECUTE format('GRANT UPDATE (estado, fecha_ultimo_calculo_exitoso, fecha_ultimo_intento, ultimo_error, version_regla) ON seguimiento.estado_indicadores TO %I', v_rol);
            EXECUTE format('GRANT UPDATE (fuentes, ids_registro_origen, estado, intentos, disponible_desde, reclamado_en, ultimo_error) ON seguimiento.cola_recalculo TO %I', v_rol);
            EXECUTE format('GRANT DELETE ON seguimiento.cola_recalculo, seguimiento.vista_cohorte TO %I', v_rol);
            EXECUTE format($g$GRANT UPDATE ON seguimiento.frecuencias_diarias, seguimiento.frecuencias_unidad,
                seguimiento.tendencias_consumo, seguimiento.rachas, seguimiento.patrones_craving,
                seguimiento.distribuciones_emocionales, seguimiento.craving_unidad, seguimiento.asociaciones_emocion_craving,
                seguimiento.adherencia_sesiones, seguimiento.uso_diario, seguimiento.adherencia_global,
                seguimiento.inactividad, seguimiento.ejecuciones_programadas, seguimiento.ejecuciones_usuario,
                seguimiento.vista_cohorte TO %I$g$, v_rol);
        END IF;
    END LOOP;

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dba') THEN
        GRANT ALL ON SCHEMA seguimiento TO dba;
        GRANT ALL ON ALL TABLES IN SCHEMA seguimiento TO dba;
        GRANT ALL ON ALL SEQUENCES IN SCHEMA seguimiento TO dba;
        GRANT ALL ON ALL FUNCTIONS IN SCHEMA seguimiento TO dba;
    END IF;
END;
$$;

COMMIT;
