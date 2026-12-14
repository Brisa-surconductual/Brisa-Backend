import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

// RF-157: procedimiento del DBA, sin endpoint. Se prueba contra PostgreSQL.
const url = process.env.DIARIO_SUPRESION_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

jest.setTimeout(60_000);

type TipoSupresion = 'ANONIMIZACION' | 'SUPRESION_TOTAL';

interface Titular {
  id: string;
  codigo: string;
  entradas: string[];
}

conPostgres('RF-157 supresión del diario con PostgreSQL', () => {
  let sql: Client;
  let consentimiento: string;

  beforeAll(async () => {
    if (!url) throw new Error('Falta la conexión de pruebas.');
    const destino = new URL(url);
    if (
      destino.hostname !== '127.0.0.1' ||
      !destino.pathname.startsWith('/brisa_diario_rf157')
    ) {
      throw new Error('La integración requiere PostgreSQL local de RF-157.');
    }
    sql = new Client({ connectionString: url });
    await sql.connect();
    const documento = await sql.query<{ id_consentimiento: string }>(
      `INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo)
       VALUES ($1, 'https://example.test/rf157', 'Consentimiento de prueba')
       RETURNING id_consentimiento`,
      ['rf157-' + randomUUID().slice(0, 8)],
    );
    consentimiento = documento.rows[0].id_consentimiento;
  });

  afterAll(async () => {
    await sql?.end();
  });

  async function comoRol<T>(
    rol: 'dba' | 'dev_backend',
    operacion: () => Promise<T>,
  ): Promise<T> {
    await sql.query(`SET ROLE ${rol}`);
    try {
      return await operacion();
    } finally {
      await sql.query('RESET ROLE');
    }
  }

  /** Participante con seudónimo, entradas, métricas, auditoría y copia en M-05. */
  async function titular(entradas = 2): Promise<Titular> {
    const id = randomUUID();
    await sql.query(
      `INSERT INTO usuario.usuarios
         (id_usuario, correo_electronico, contrasena_hash, estado_registro,
          consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento, fecha_registro)
       VALUES ($1, $2, $3, 'REGISTRO_COMPLETO', true, true, $4, now())`,
      [id, `${id}@example.test`, randomUUID(), consentimiento],
    );
    const {
      rows: [{ codigo }],
    } = await sql.query<{ codigo: string }>(
      'SELECT administrativo.fn_obtener_codigo_participante($1) AS codigo',
      [id],
    );
    for (let i = 0; i < entradas; i++) {
      await sql.query(
        `SELECT diario.registrar_entrada($1, $2, 'NEUTRO', 2::smallint, false)`,
        [id, `Texto privado ${i}`],
      );
    }
    // La copia de M-05 (RF-54) se llena como lo hará Seguimiento.
    await sql.query(
      `SELECT seguimiento.fn_consolidar_entrada_diario(e.id_entrada, e.id_usuario,
         e.codigo_estado, e.version_catalogo_estado, e.nivel_deseo_consumo,
         e.deseo_no_seguro, e.fecha_hora_registro)
       FROM diario.entradas e WHERE e.id_usuario = $1`,
      [id],
    );
    await sql.query(
      'SELECT diario.refrescar_metricas_actividad($1, clock_timestamp())',
      [id],
    );
    await sql.query(
      `INSERT INTO diario.auditoria_entradas (tipo_evento, id_usuario, detalle)
       VALUES ('EXPOSICION_SEGUIMIENTO', $1, '{"resultado":"EXITOSA"}')`,
      [id],
    );
    const filas = await sql.query<{ id_entrada: string }>(
      'SELECT id_entrada FROM diario.entradas WHERE id_usuario = $1',
      [id],
    );
    return { id, codigo, entradas: filas.rows.map((f) => f.id_entrada) };
  }

  /** El DBA registra la solicitud y, tras comprobar la identidad, la verifica. */
  function solicitud(
    { codigo }: Titular,
    tipo: TipoSupresion,
    verificada = true,
  ): Promise<string> {
    return comoRol('dba', async () => {
      const {
        rows: [{ id_solicitud }],
      } = await sql.query<{ id_solicitud: string }>(
        `INSERT INTO diario.solicitudes_supresion
           (codigo_participante, tipo_supresion, referencia_canal, fecha_solicitud)
         VALUES ($1, $2, 'caso-prueba', current_date)
         RETURNING id_solicitud`,
        [codigo, tipo],
      );
      if (verificada) {
        await sql.query(
          `UPDATE diario.solicitudes_supresion
           SET estado = 'VERIFICADA', fecha_verificacion = now()
           WHERE id_solicitud = $1`,
          [id_solicitud],
        );
      }
      return id_solicitud;
    });
  }

  async function ejecutar(
    idSolicitud: string,
    rol: 'dba' | 'dev_backend' = 'dba',
  ): Promise<number> {
    return comoRol(rol, async () => {
      const {
        rows: [{ afectadas }],
      } = await sql.query<{ afectadas: number }>(
        'SELECT diario.ejecutar_supresion($1) AS afectadas',
        [idSolicitud],
      );
      return afectadas;
    });
  }

  async function estado({ id, entradas }: Titular) {
    const {
      rows: [fila],
    } = await sql.query<Record<string, number>>(
      `SELECT
         (SELECT count(*) FROM diario.entradas WHERE id_entrada = ANY($2))::int AS entradas,
         (SELECT count(*) FROM diario.entradas WHERE id_usuario = $1)::int AS vinculadas,
         (SELECT count(*) FROM diario.entradas_contenido WHERE id_entrada = ANY($2))::int AS textos,
         (SELECT count(*) FROM seguimiento.entradas_diario WHERE id_entrada = ANY($2))::int AS copia_m05,
         (SELECT count(*) FROM seguimiento.entradas_diario WHERE id_usuario = $1)::int AS copia_vinculada,
         (SELECT count(*) FROM administrativo.seudonimos_participante WHERE id_usuario = $1)::int AS seudonimo`,
      [id, entradas],
    );
    return fila;
  }

  const intacto = {
    entradas: 2,
    vinculadas: 2,
    textos: 2,
    copia_m05: 2,
    copia_vinculada: 2,
    seudonimo: 1,
  };

  /** Tablas, de cualquier esquema, que aún mencionan al titular. */
  async function rastro({ id, codigo }: Titular): Promise<string[]> {
    const { rows: tablas } = await sql.query<{ tabla: string }>(
      `SELECT format('%I.%I', schemaname, tablename) AS tabla FROM pg_tables
       WHERE schemaname NOT IN ('pg_catalog', 'information_schema')`,
    );
    const conRastro: string[] = [];
    for (const { tabla } of tablas) {
      const { rowCount } = await sql.query(
        `SELECT 1 FROM ${tabla} x
         WHERE strpos(x::text, $1) > 0 OR strpos(x::text, $2) > 0 LIMIT 1`,
        [id, codigo],
      );
      if (rowCount) conRastro.push(tabla);
    }
    return conRastro.sort();
  }

  async function datosSolicitud(idSolicitud: string) {
    const {
      rows: [fila],
    } = await sql.query<{
      estado: string;
      entradas_afectadas: number | null;
      ejecutado_por: string | null;
    }>(
      `SELECT estado, entradas_afectadas, ejecutado_por
       FROM diario.solicitudes_supresion WHERE id_solicitud = $1`,
      [idSolicitud],
    );
    return fila;
  }

  it('no ejecuta una solicitud sin verificar', async () => {
    const persona = await titular();
    const id = await solicitud(persona, 'SUPRESION_TOTAL', false);

    await expect(ejecutar(id)).rejects.toMatchObject({ code: 'DR007' });

    expect(await estado(persona)).toEqual(intacto);
    expect((await datosSolicitud(id)).estado).toBe('REGISTRADA');
  });

  it('niega la ejecución al rol de la aplicación', async () => {
    const persona = await titular();
    const id = await solicitud(persona, 'SUPRESION_TOTAL');

    await expect(ejecutar(id, 'dev_backend')).rejects.toMatchObject({
      code: '42501',
    });

    expect(await estado(persona)).toEqual(intacto);
  });

  it('anonimiza: borra el texto y desvincula entradas, copia de M-05 y seudónimo', async () => {
    const persona = await titular();
    const otra = await titular();
    const id = await solicitud(persona, 'ANONIMIZACION');

    expect(await ejecutar(id)).toBe(2);

    expect(await estado(persona)).toEqual({
      entradas: 2,
      vinculadas: 0,
      textos: 0,
      copia_m05: 2,
      copia_vinculada: 0,
      seudonimo: 0,
    });
    expect(await rastro(persona)).toEqual([
      'diario.solicitudes_supresion',
      'seguimiento.cola_recalculo',
      'seguimiento.recalculos_adherencia',
      'usuario.usuarios',
    ]);
    expect(await datosSolicitud(id)).toMatchObject({
      estado: 'EJECUTADA',
      entradas_afectadas: 2,
    });
    expect((await datosSolicitud(id)).ejecutado_por).not.toBeNull();
    expect(await estado(otra)).toEqual(intacto);
  });

  it('suprime por completo las entradas y su copia en M-05', async () => {
    const persona = await titular();
    const otra = await titular();
    const id = await solicitud(persona, 'SUPRESION_TOTAL');

    expect(await ejecutar(id)).toBe(2);

    expect(await estado(persona)).toEqual({
      entradas: 0,
      vinculadas: 0,
      textos: 0,
      copia_m05: 0,
      copia_vinculada: 0,
      seudonimo: 0,
    });
    expect(await rastro(persona)).toEqual([
      'diario.solicitudes_supresion',
      'seguimiento.cola_recalculo',
      'seguimiento.recalculos_adherencia',
      'usuario.usuarios',
    ]);
    expect(await estado(otra)).toEqual(intacto);
  });

  /** Entrada con deseo 4 consolidada con su alerta, más una alerta del chat. */
  async function conAlertas(): Promise<Titular> {
    const persona = await titular(0);
    await sql.query(
      `SELECT diario.registrar_entrada($1, 'Texto privado', 'NEUTRO', 4::smallint, false)`,
      [persona.id],
    );
    await sql.query(
      `SELECT seguimiento.fn_consolidar_entrada_diario(e.id_entrada, e.id_usuario,
         e.codigo_estado, e.version_catalogo_estado, e.nivel_deseo_consumo,
         e.deseo_no_seguro, e.fecha_hora_registro),
         seguimiento.fn_registrar_episodio_craving(e.id_usuario, 'DIARIO',
           e.id_entrada, e.nivel_deseo_consumo, e.fecha_hora_registro)
       FROM diario.entradas e WHERE e.id_usuario = $1`,
      [persona.id],
    );
    await sql.query(
      `SELECT seguimiento.fn_registrar_episodio_craving($1, 'CHAT', $2, 8, now())`,
      [persona.id, randomUUID()],
    );
    const filas = await sql.query<{ id_entrada: string }>(
      'SELECT id_entrada FROM diario.entradas WHERE id_usuario = $1',
      [persona.id],
    );
    return { ...persona, entradas: filas.rows.map((f) => f.id_entrada) };
  }

  async function derivados({ id }: Titular) {
    const alertas = await sql.query<{ origen: string }>(
      `SELECT origen::text AS origen FROM seguimiento.episodios_craving
        WHERE id_usuario = $1 ORDER BY origen`,
      [id],
    );
    const pendientes = await sql.query(
      `SELECT 1 FROM seguimiento.consolidaciones_diario_pendientes
        WHERE id_usuario = $1`,
      [id],
    );
    const cola = await sql.query(
      `SELECT fuentes::text AS fuentes, cardinality(ids_registro_origen) AS ids
         FROM seguimiento.cola_recalculo WHERE id_usuario = $1`,
      [id],
    );
    return {
      alertas: alertas.rows.map((f) => f.origen),
      pendientes: pendientes.rowCount,
      cola: cola.rows,
    };
  }

  it.each(['ANONIMIZACION', 'SUPRESION_TOTAL'] as const)(
    '%s elimina las alertas del diario, conserva las demás y pide recalcular',
    async (tipo) => {
      const persona = await conAlertas();
      const otra = await conAlertas();
      expect((await derivados(persona)).alertas).toEqual(['CHAT', 'DIARIO']);

      await ejecutar(await solicitud(persona, tipo));

      expect(await derivados(persona)).toEqual({
        alertas: ['CHAT'],
        pendientes: 0,
        cola: [{ fuentes: '{NUEVA_ENTRADA_DIARIO}', ids: 0 }],
      });
      expect(await derivados(otra)).toEqual({
        alertas: ['CHAT', 'DIARIO'],
        pendientes: 1,
        cola: [],
      });
    },
  );

  it('no permite borrar una alerta del diario si la entrada sigue vigente', async () => {
    const persona = await conAlertas();

    await expect(
      sql.query(
        'DELETE FROM seguimiento.episodios_craving WHERE id_usuario = $1',
        [persona.id],
      ),
    ).rejects.toMatchObject({ code: 'SG403' });
  });

  it('deja auditoría de la ejecución sin datos personales', async () => {
    const persona = await titular();
    const id = await solicitud(persona, 'ANONIMIZACION');

    await ejecutar(id);

    const { rows } = await sql.query(
      `SELECT id_usuario, id_actor, id_entrada, detalle FROM diario.auditoria_entradas
       WHERE tipo_evento = 'SUPRESION_EJECUTADA' AND detalle ->> 'id_solicitud' = $1`,
      [id],
    );
    expect(rows).toEqual([
      {
        id_usuario: null,
        id_actor: null,
        id_entrada: null,
        detalle: {
          id_solicitud: id,
          tipo_supresion: 'ANONIMIZACION',
          entradas_afectadas: 2,
        },
      },
    ]);
  });

  it('atiende sin cambios a un titular sin entradas', async () => {
    const persona = await titular(0);
    const id = await solicitud(persona, 'SUPRESION_TOTAL');

    expect(await ejecutar(id)).toBe(0);

    expect(await datosSolicitud(id)).toMatchObject({
      estado: 'EJECUTADA',
      entradas_afectadas: 0,
    });
  });

  it('revierte todo si la ejecución falla en el último paso', async () => {
    const persona = await titular();
    const id = await solicitud(persona, 'SUPRESION_TOTAL');
    await sql.query(`
      CREATE FUNCTION public.rf157_fallo() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'fallo de prueba'; END $$;
      CREATE TRIGGER rf157_fallo BEFORE DELETE ON administrativo.seudonimos_participante
      FOR EACH ROW EXECUTE FUNCTION public.rf157_fallo();
    `);
    try {
      await expect(ejecutar(id)).rejects.toThrow('fallo de prueba');
    } finally {
      await sql.query('DROP FUNCTION public.rf157_fallo() CASCADE');
    }

    expect(await estado(persona)).toEqual(intacto);
    expect((await datosSolicitud(id)).estado).toBe('VERIFICADA');
  });
});
