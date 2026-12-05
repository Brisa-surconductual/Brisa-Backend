const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { after, before, it } = require('node:test');
const { setTimeout: esperar } = require('node:timers/promises');
const { Client } = require('pg');

const url = process.env.DIARIO_CATALOGOS_TEST_DATABASE_URL;
assert.ok(
  url,
  'Define DIARIO_CATALOGOS_TEST_DATABASE_URL con una base local migrada.',
);
const destino = new URL(url);
assert.equal(destino.hostname, '127.0.0.1');
assert.match(destino.pathname, /^\/brisa_diario_catalogos(?:_[a-z0-9]+)?$/u);

const estado = 'ESTADO_EMOCIONAL';
const banco = 'BANCO_PALABRAS';
const categoria = 'MANEJO_RECAIDAS_AUTOCOMPASION';
const crearCliente = () =>
  new Client({ connectionString: url, statement_timeout: 8000 });
const db = crearCliente();

before(() => db.connect());
after(() => db.end());

async function transaccion(operacion) {
  await db.query('BEGIN');
  try {
    await db.query('SET LOCAL ROLE dba');
    await operacion();
  } finally {
    await db.query('ROLLBACK');
  }
}

async function rechazar(sentencia, parametros, codigo) {
  await db.query('SAVEPOINT intento');
  try {
    await assert.rejects(() => db.query(sentencia, parametros), {
      code: codigo,
    });
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT intento');
    await db.query('RELEASE SAVEPOINT intento');
  }
}

async function crearVersion(tipo, cliente = db) {
  const {
    rows: [{ version }],
  } = await cliente.query(
    `INSERT INTO diario.versiones_catalogo (tipo_catalogo, version, descripcion_cambio, referencia_validacion)
     SELECT $1::diario.tipo_catalogo_enum, COALESCE(max(version), 0) + 1, 'Fixture de integración', 'ACTA-FICTICIA-PRUEBAS'
     FROM diario.versiones_catalogo WHERE tipo_catalogo = $1
     RETURNING version`,
    [tipo],
  );
  return version;
}

const activar = (tipo, version, cliente = db) =>
  cliente.query('SELECT diario.activar_version_catalogo($1, $2)', [
    tipo,
    version,
  ]);

async function vigentes(tipo, cliente = db) {
  const { rows } = await cliente.query(
    'SELECT version FROM diario.versiones_catalogo WHERE tipo_catalogo = $1 AND vigente',
    [tipo],
  );
  return rows.map(({ version }) => version);
}

async function cargarEstados(
  version,
  codigos = ['NEUTRO', 'NO_SEGURO', 'ANSIOSO'],
) {
  await db.query(
    `INSERT INTO diario.catalogo_estado_emocional (version_catalogo,codigo_estado,etiqueta,orden)
     SELECT $1, codigo, 'Etiqueta de prueba ' || codigo, indice
     FROM unnest($2::varchar[]) WITH ORDINALITY AS entrada(codigo, indice)`,
    [version, codigos],
  );
}

async function cargarBanco(
  version,
  cantidad,
  prefijo = 'término',
  faltante = false,
) {
  await db.query(
    `INSERT INTO diario.banco_palabras (version_banco, categoria, palabra)
     SELECT $1, c.categoria, $3 || ' ' || chr(96 + n)
     FROM unnest(enum_range(NULL::diario.categoria_palabra_enum)) AS c(categoria)
     CROSS JOIN LATERAL generate_series(1, $2::int - CASE WHEN $4 AND c.categoria = $5 THEN 1 ELSE 0 END) n`,
    [version, cantidad, prefijo, faltante, categoria],
  );
}

const cargarMapeo = (version) =>
  db.query('SELECT diario.cargar_mapeo_por_defecto($1)', [version]);

async function crearEstudiante() {
  await db.query('RESET ROLE');
  const id = randomUUID();
  const {
    rows: [{ id_consentimiento: documento }],
  } = await db.query(
    `INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo, vigente)
     VALUES ($1, 'https://example.test/rf156', 'Consentimiento sintético', true) RETURNING id_consentimiento`,
    ['rf156-' + id.slice(0, 8)],
  );
  await db.query(
    `INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, estado_registro,
                                    consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
     VALUES ($1, $2, $3, 'REGISTRO_COMPLETO', true, true, $4)`,
    [id, id + '@example.test', randomUUID(), documento],
  );
  return id;
}

it('conserva la versión de estados vigente al rechazar la ausencia de NEUTRO o NO_SEGURO', () =>
  transaccion(async () => {
    const anterior = await vigentes(estado);
    for (const codigos of [
      ['NO_SEGURO', 'ANSIOSO'],
      ['NEUTRO', 'ANSIOSO'],
    ]) {
      const nueva = await crearVersion(estado);
      await cargarEstados(nueva, codigos);
      await rechazar(
        'SELECT diario.activar_version_catalogo($1, $2)',
        [estado, nueva],
        'DR006',
      );
      assert.deepEqual(await vigentes(estado), anterior);
    }
  }));

it('rechaza un banco con una categoría de siete palabras o con mapeo incompleto', () =>
  transaccion(async () => {
    const anterior = await vigentes(banco);
    const corto = await crearVersion(banco);
    await cargarBanco(corto, 8, 'prueba corta', true);
    await cargarMapeo(corto);
    await rechazar(
      'SELECT diario.activar_version_catalogo($1, $2)',
      [banco, corto],
      'DR006',
    );
    const sinMapeo = await crearVersion(banco);
    await cargarBanco(sinMapeo, 8);
    await db.query(
      `INSERT INTO diario.mapeo_evento_categoria (version_banco, evento_activacion, categoria)
       VALUES ($1, 'CONSUMO_REPORTADO', $2)`,
      [sinMapeo, categoria],
    );
    await rechazar(
      'SELECT diario.activar_version_catalogo($1, $2)',
      [banco, sinMapeo],
      'DR006',
    );
    assert.deepEqual(await vigentes(banco), anterior);
    await rechazar(
      "UPDATE diario.parametros SET valor_entero = 7 WHERE clave = 'nube_min_palabras'",
      [],
      '23514',
    );
  }));

it('permite que RF-42 y el historial lean las etiquetas de su propia versión tras publicar estados nuevos', () =>
  transaccion(async () => {
    const estudiante = await crearEstudiante();
    const registrar = () =>
      db.query(
        `SELECT * FROM diario.registrar_entrada($1, 'Texto sintético de prueba', 'NEUTRO', 3::smallint, false, NULL)`,
        [estudiante],
      );
    const {
      rows: [{ etiqueta: anterior }],
    } = await db.query(
      "SELECT etiqueta FROM diario.vw_estados_emocionales_vigentes WHERE codigo_estado = 'NEUTRO'",
    );
    const {
      rows: [primera],
    } = await registrar();
    await db.query('SET LOCAL ROLE dba');
    const version = await crearVersion(estado);
    await cargarEstados(version);
    await activar(estado, version);
    assert.deepEqual(await vigentes(estado), [version]);
    await db.query('SET LOCAL ROLE dev_backend');
    const { rows } = await db.query(
      'SELECT version_catalogo, codigo_estado FROM diario.vw_estados_emocionales_vigentes ORDER BY orden',
    );
    assert.deepEqual(
      rows.map((r) => [r.version_catalogo, r.codigo_estado]),
      [
        [version, 'NEUTRO'],
        [version, 'NO_SEGURO'],
        [version, 'ANSIOSO'],
      ],
    );
    await db.query('RESET ROLE');
    const {
      rows: [segunda],
    } = await registrar();
    const historial = await db.query(
      'SELECT id_entrada, codigo_estado, etiqueta_estado FROM diario.listar_historial($1, 1, 20)',
      [estudiante],
    );
    assert.deepEqual(
      historial.rows.find((r) => r.id_entrada === primera.id_entrada),
      {
        id_entrada: primera.id_entrada,
        codigo_estado: 'NEUTRO',
        etiqueta_estado: anterior,
      },
    );
    assert.deepEqual(
      historial.rows.find((r) => r.id_entrada === segunda.id_entrada),
      {
        id_entrada: segunda.id_entrada,
        codigo_estado: 'NEUTRO',
        etiqueta_estado: 'Etiqueta de prueba NEUTRO',
      },
    );
  }));

it('usa de inmediato las palabras de la versión vigente en sugerencias nuevas y conserva la nube guardada', () =>
  transaccion(async () => {
    const estudiante = await crearEstudiante();
    const sugerir = async (ocurrencia) => {
      await db.query('RESET ROLE');
      const {
        rows: [fila],
      } = await db.query(
        `SELECT * FROM diario.generar_sugerencia($1, 'CONSUMO_REPORTADO', $2)`,
        [estudiante, ocurrencia],
      );
      await db.query('SET LOCAL ROLE dba');
      return fila;
    };

    await db.query('SET LOCAL ROLE dba');
    const anterior = await crearVersion(banco);
    await cargarBanco(anterior, 8, 'primera');
    await cargarMapeo(anterior);
    await activar(banco, anterior);
    const previa = await sugerir('ocurrencia-anterior');
    assert.equal(previa.categoria, categoria);
    assert.equal(previa.palabras.length, 8);
    assert.ok(
      previa.palabras.every(({ palabra }) => palabra.startsWith('primera ')),
    );

    const nueva = await crearVersion(banco);
    await cargarBanco(nueva, 8, 'segunda');
    await cargarMapeo(nueva);
    await activar(banco, nueva);
    assert.deepEqual(await vigentes(banco), [nueva]);
    assert.deepEqual(
      (await sugerir('ocurrencia-anterior')).palabras,
      previa.palabras,
    );
    const posterior = await sugerir('ocurrencia-nueva');
    assert.equal(posterior.palabras.length, 8);
    assert.ok(
      posterior.palabras.every(({ palabra }) => palabra.startsWith('segunda ')),
    );
  }));

it('impide borrar, vaciar, editar o agregar valores publicados y solo permite desactivar valores permitidos', () =>
  transaccion(async () => {
    const version = await crearVersion(estado);
    await cargarEstados(version);
    await activar(estado, version);
    await rechazar(
      'DELETE FROM diario.versiones_catalogo WHERE tipo_catalogo = $1 AND version = $2',
      [estado, version],
      'DR005',
    );
    await rechazar(
      'UPDATE diario.versiones_catalogo SET vigente = false WHERE tipo_catalogo = $1',
      [estado],
      '42501',
    );
    await rechazar(
      "UPDATE diario.catalogo_estado_emocional SET etiqueta = 'Otro' WHERE version_catalogo = $1",
      [version],
      'DR005',
    );
    await rechazar(
      "UPDATE diario.catalogo_estado_emocional SET activo = false WHERE version_catalogo = $1 AND codigo_estado = 'NEUTRO'",
      [version],
      'DR006',
    );
    await rechazar(
      "INSERT INTO diario.catalogo_estado_emocional (version_catalogo,codigo_estado,etiqueta,orden) VALUES ($1,'TRISTE','Triste',8)",
      [version],
      'DR005',
    );
    await db.query(
      "UPDATE diario.catalogo_estado_emocional SET activo = false WHERE version_catalogo = $1 AND codigo_estado = 'ANSIOSO'",
      [version],
    );
    await rechazar(
      "UPDATE diario.catalogo_estado_emocional SET activo = true WHERE version_catalogo = $1 AND codigo_estado = 'ANSIOSO'",
      [version],
      'DR005',
    );

    const siguiente = await crearVersion(estado);
    await cargarEstados(siguiente);
    await activar(estado, siguiente);
    await rechazar(
      "INSERT INTO diario.catalogo_estado_emocional (version_catalogo,codigo_estado,etiqueta,orden) VALUES ($1,'TRISTE','Triste',8)",
      [version],
      'DR005',
    );
    await rechazar(
      'DELETE FROM diario.catalogo_estado_emocional WHERE version_catalogo = $1',
      [version],
      'DR005',
    );
    await activar(estado, version);
    assert.deepEqual(await vigentes(estado), [version]);

    const bancoNuevo = await crearVersion(banco);
    await cargarBanco(bancoNuevo, 9);
    await cargarMapeo(bancoNuevo);
    await activar(banco, bancoNuevo);
    await rechazar('TRUNCATE diario.banco_palabras', [], 'DR005');
    await rechazar(
      'DELETE FROM diario.banco_palabras WHERE version_banco = $1',
      [bancoNuevo],
      'DR005',
    );
    await rechazar(
      'UPDATE diario.banco_palabras SET peso = 3 WHERE version_banco = $1',
      [bancoNuevo],
      'DR005',
    );
    await rechazar(
      'DELETE FROM diario.mapeo_evento_categoria WHERE version_banco = $1',
      [bancoNuevo],
      'DR005',
    );
    await db.query(
      "UPDATE diario.banco_palabras SET activo = false WHERE version_banco = $1 AND categoria = $2 AND palabra = 'término a'",
      [bancoNuevo, categoria],
    );
    await rechazar(
      "UPDATE diario.banco_palabras SET activo = false WHERE version_banco = $1 AND categoria = $2 AND palabra = 'término b'",
      [bancoNuevo, categoria],
      'DR006',
    );
    await rechazar(
      "UPDATE diario.banco_palabras SET activo = true WHERE version_banco = $1 AND categoria = $2 AND palabra = 'término a'",
      [bancoNuevo, categoria],
      'DR005',
    );
  }));

it('rechaza dígitos y arrobas al cargar y mantiene al backend sin permisos de edición o publicación', () =>
  transaccion(async () => {
    const version = await crearVersion(banco);
    const insertar =
      'INSERT INTO diario.banco_palabras (version_banco, categoria, palabra) VALUES ($1, $2, $3)';
    for (const palabra of [
      'dato 1',
      'dato@dominio',
      'dato ٣',
      'dato＠dominio',
    ]) {
      await rechazar(insertar, [version, categoria, palabra], '23514');
    }
    await db.query(insertar, [version, categoria, 'mención válida']);
    await db.query('SET LOCAL ROLE dev_backend');
    await rechazar(insertar, [version, categoria, 'otro dato'], '42501');
    await rechazar(
      'SELECT diario.activar_version_catalogo($1, $2)',
      [banco, version],
      '42501',
    );
  }));

async function esperarBloqueo(pid) {
  for (let n = 0; n < 80; n++) {
    const {
      rows: [{ ocupado }],
    } = await db.query(
      'SELECT cardinality(pg_blocking_pids($1)) > 0 AS ocupado',
      [pid],
    );
    if (ocupado) return;
    await esperar(15);
  }
  assert.fail('La segunda transacción debe esperar el bloqueo.');
}

it('serializa dos desactivaciones para que la categoría no quede con siete palabras', async () => {
  const intactas = await vigentes(banco);
  await db.query('BEGIN; SET LOCAL ROLE dba');
  let version;
  try {
    version = await crearVersion(banco);
    await cargarBanco(version, 9);
    await cargarMapeo(version);
    await activar(banco, version);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }

  const otro = crearCliente();
  await otro.connect();
  try {
    await db.query('BEGIN; SET LOCAL ROLE dba');
    await otro.query('BEGIN; SET LOCAL ROLE dba');
    const {
      rows: [{ pid }],
    } = await otro.query('SELECT pg_backend_pid() AS pid');
    const desactivar = `UPDATE diario.banco_palabras SET activo = false
      WHERE version_banco = $1 AND categoria = $2 AND palabra = $3`;
    await db.query(desactivar, [version, categoria, 'término a']);
    const intento = otro
      .query(desactivar, [version, categoria, 'término b'])
      .catch((error) => error);

    await esperarBloqueo(pid);
    await db.query('COMMIT');
    assert.equal((await intento).code, 'DR006');
    await otro.query('ROLLBACK');
    const {
      rows: [{ total }],
    } = await db.query(
      'SELECT count(*)::int AS total FROM diario.vw_banco_palabras_vigente WHERE categoria = $1',
      [categoria],
    );
    assert.equal(total, 8);
  } finally {
    await db.query('ROLLBACK');
    await otro.end();
    if (intactas.length === 1) await activar(banco, intactas[0]);
    else
      await db.query(
        "UPDATE diario.versiones_catalogo SET vigente = false WHERE tipo_catalogo = 'BANCO_PALABRAS' AND vigente",
      );
  }
});

it('serializa publicaciones concurrentes y expone la versión confirmada en otra sesión', async () => {
  const [anterior] = await vigentes(estado);
  await db.query('BEGIN; SET LOCAL ROLE dba');
  let primera;
  let segunda;
  try {
    primera = await crearVersion(estado);
    await cargarEstados(primera);
    segunda = await crearVersion(estado);
    await cargarEstados(segunda);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }

  const otro = crearCliente();
  const lector = crearCliente();
  await otro.connect();
  try {
    await lector.connect();
    await lector.query('SET ROLE dev_backend');
    const versionesVisibles = async () => {
      const { rows } = await lector.query(
        'SELECT DISTINCT version_catalogo FROM diario.vw_estados_emocionales_vigentes',
      );
      return rows.map(({ version_catalogo }) => version_catalogo);
    };
    await db.query('BEGIN; SET LOCAL ROLE dba');
    await otro.query('BEGIN; SET LOCAL ROLE dba');
    const {
      rows: [{ pid }],
    } = await otro.query('SELECT pg_backend_pid() AS pid');

    await activar(estado, primera);
    assert.deepEqual(await versionesVisibles(), [anterior]);
    const publicacion = activar(estado, segunda, otro).then(
      () => null,
      (error) => error,
    );
    await esperarBloqueo(pid);
    await db.query('COMMIT');
    assert.equal(await publicacion, null);
    assert.deepEqual(await versionesVisibles(), [primera]);
    await otro.query('COMMIT');
    assert.deepEqual(await versionesVisibles(), [segunda]);
  } finally {
    await db.query('ROLLBACK');
    await otro.end();
    await lector.end();
    await activar(estado, anterior);
  }
});
