import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { CanalTexto } from '../../src/modules/gamificacion/domain/enums/canal-texto.enum';
import { CondicionLogro } from '../../src/modules/gamificacion/domain/enums/condicion-logro.enum';
import { EstadoAgregacion } from '../../src/modules/gamificacion/domain/enums/estado-agregacion.enum';
import { EstadoCapitulo } from '../../src/modules/gamificacion/domain/enums/estado-capitulo.enum';
import { EstadoLogro } from '../../src/modules/gamificacion/domain/enums/estado-logro.enum';
import { EstadoMapeo } from '../../src/modules/gamificacion/domain/enums/estado-mapeo.enum';
import { EstadoPerfil } from '../../src/modules/gamificacion/domain/enums/estado-perfil.enum';
import { EstadoPresentacion } from '../../src/modules/gamificacion/domain/enums/estado-presentacion.enum';
import { EstadoRecursoBrisa } from '../../src/modules/gamificacion/domain/enums/estado-recurso-brisa.enum';
import { EtapaBrisa } from '../../src/modules/gamificacion/domain/enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../../src/modules/gamificacion/domain/enums/expresion-brisa.enum';
import { FaseNarrativa } from '../../src/modules/gamificacion/domain/enums/fase-narrativa.enum';
import { ResultadoValidacionLenguaje } from '../../src/modules/gamificacion/domain/enums/resultado-validacion-lenguaje.enum';
import { SituacionVoz } from '../../src/modules/gamificacion/domain/enums/situacion-voz.enum';
import { TipoCelebracion } from '../../src/modules/gamificacion/domain/enums/tipo-celebracion.enum';
import { TipoEventoNarrativo } from '../../src/modules/gamificacion/domain/enums/tipo-evento-narrativo.enum';
import { TipoInteraccion } from '../../src/modules/gamificacion/domain/enums/tipo-interaccion.enum';
import { TipoRecursoBrisa } from '../../src/modules/gamificacion/domain/enums/tipo-recurso-brisa.enum';
import { TonoVoz } from '../../src/modules/gamificacion/domain/enums/tono-voz.enum';

// Requiere una base PostgreSQL local, desechable y ya migrada, con el rol
// brisa_app y los permisos de sus esquemas.
const url = process.env.GAMIFICACION_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

const DUPLICADO = '23505';
const REGLA = '23514';
const DENEGADO = '42501';

conPostgres('HU #679: esquema de M-06 en PostgreSQL', () => {
  let db: Client;

  beforeAll(async () => {
    db = new Client({ connectionString: url });
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });
  // Cada prueba trabaja en una transacción que se descarta.
  beforeEach(async () => {
    await db.query('BEGIN');
  });
  afterEach(async () => {
    await db.query('ROLLBACK');
  });

  const uno = async <T = string>(sql: string, valores: unknown[] = []) => {
    const { rows } = await db.query<Record<string, unknown>>(sql, valores);
    return Object.values(rows[0] ?? {})[0] as T;
  };
  /** Ejecuta en un savepoint y devuelve el SQLSTATE del rechazo, si lo hay. */
  const codigo = async (sql: string, valores: unknown[] = []) => {
    await db.query('SAVEPOINT s');
    try {
      await db.query(sql, valores);
      await db.query('RELEASE SAVEPOINT s');
      return undefined;
    } catch (error) {
      await db.query('ROLLBACK TO SAVEPOINT s');
      return (error as { code: string }).code;
    }
  };

  const usuario = () =>
    uno(
      `INSERT INTO usuario.usuarios (correo_electronico, contrasena_hash)
       VALUES ($1, 'x') RETURNING id_usuario`,
      [`${randomUUID()}@example.test`],
    );
  const capitulo = (orden: number) =>
    uno(
      `INSERT INTO gamificacion.capitulo (id_fase, orden_capitulo)
       VALUES ('INICIO', $1) RETURNING id_capitulo`,
      [orden],
    );
  const unidadDe = (cronograma: string, orden: number) =>
    uno(
      `INSERT INTO cronograma.unidades_temporales
         (id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
       VALUES ($1, 'Semana ' || $2::int, $2::int,
               date '2027-01-01' + 7 * ($2::int - 1),
               date '2027-01-07' + 7 * ($2::int - 1))
       RETURNING id_unidad_temporal`,
      [cronograma, orden],
    );
  const unidad = async () => {
    const cronograma = await uno(
      `INSERT INTO cronograma.cronogramas (nombre_cronograma)
       VALUES ($1) RETURNING id_cronograma`,
      [`m06-${randomUUID()}`],
    );
    return { cronograma, id: await unidadDe(cronograma, 1) };
  };
  const MAPEAR = `INSERT INTO gamificacion.mapeo (id_unidad_temporal, id_capitulo)
                  VALUES ($1, $2)`;

  it('siembra 3 fases, 5 imágenes de etapa y 10 accesorios en borrador', async () => {
    expect(await uno('SELECT count(*)::int FROM gamificacion.fase')).toBe(3);
    const { rows } = await db.query(
      `SELECT tipo::text, count(*)::int AS total,
              bool_and(estado = 'BORRADOR') AS borrador
       FROM gamificacion.recurso GROUP BY tipo ORDER BY tipo::text`,
    );
    expect(rows).toEqual([
      { tipo: 'ACCESORIO', total: 10, borrador: true },
      { tipo: 'IMAGEN_ETAPA', total: 5, borrador: true },
    ]);
  });

  it('un solo perfil por usuario, que puede no tener capítulo', async () => {
    const id = await usuario();
    const sql =
      'INSERT INTO gamificacion.perfil_narrativo (id_usuario) VALUES ($1)';
    expect(await codigo(sql, [id])).toBeUndefined();
    expect(await codigo(sql, [id])).toBe(DUPLICADO);
  });

  it('no repite el orden en una fase y permite reordenar', async () => {
    const a = await capitulo(901);
    const b = await capitulo(902);
    expect(
      await codigo(
        `INSERT INTO gamificacion.capitulo (id_fase, orden_capitulo)
         VALUES ('INICIO', 901)`,
      ),
    ).toBe(DUPLICADO);
    await db.query('SET CONSTRAINTS ALL DEFERRED');
    const mover = `UPDATE gamificacion.capitulo SET orden_capitulo = $2
                   WHERE id_capitulo = $1`;
    await db.query(mover, [a, 902]);
    await db.query(mover, [b, 901]);
    expect(await codigo('SET CONSTRAINTS ALL IMMEDIATE')).toBeUndefined();
  });

  it('mapea 1:1 dentro del cronograma y comparte capítulos entre cronogramas', async () => {
    const a = await capitulo(901);
    const b = await capitulo(902);
    const u1 = await unidad();
    const u2 = await unidad();
    expect(await codigo(MAPEAR, [u1.id, a])).toBeUndefined();
    expect(await codigo(MAPEAR, [u2.id, a])).toBeUndefined();
    expect(await codigo(MAPEAR, [u1.id, b])).toBe(DUPLICADO);
    const segunda = await unidadDe(u1.cronograma, 2);
    expect(await codigo(MAPEAR, [segunda, a])).toBe(DUPLICADO);
  });

  it('toma el cronograma de la unidad aunque llegue otro', async () => {
    const u = await unidad();
    const otro = await unidad();
    const cronograma = await uno(
      `INSERT INTO gamificacion.mapeo
         (id_cronograma, id_unidad_temporal, id_capitulo)
       VALUES ($1, $2, $3) RETURNING id_cronograma`,
      [otro.cronograma, u.id, await capitulo(901)],
    );
    expect(cronograma).toBe(u.cronograma);
  });

  it('no publica un capítulo incompleto ni tiene dos borradores', async () => {
    const c = await capitulo(901);
    const sql = `INSERT INTO gamificacion.contenido_capitulo
                   (id_capitulo, version, estado, creado_por)
                 VALUES ($1, $2, $3, gen_random_uuid())`;
    expect(await codigo(sql, [c, 1, 'PUBLICADO'])).toBe(REGLA);
    expect(await codigo(sql, [c, 1, 'BORRADOR'])).toBeUndefined();
    expect(await codigo(sql, [c, 2, 'BORRADOR'])).toBe(DUPLICADO);
  });

  it('no repite logro ni celebración para el mismo usuario', async () => {
    const u = await usuario();
    const logro = await uno(
      'INSERT INTO gamificacion.logro DEFAULT VALUES RETURNING id_logro',
    );
    const version = await uno(
      `INSERT INTO gamificacion.logro_version (id_logro, version, nombre, creado_por)
       VALUES ($1, 1, 'Primer tramo', gen_random_uuid()) RETURNING id_version`,
      [logro],
    );
    const ganar = `INSERT INTO gamificacion.logro_usuario
                     (id_usuario, id_logro, id_version_logro)
                   VALUES ($1, $2, $3)`;
    expect(await codigo(ganar, [u, logro, version])).toBeUndefined();
    expect(await codigo(ganar, [u, logro, version])).toBe(DUPLICADO);

    const porLogro = `INSERT INTO gamificacion.celebracion
                        (id_usuario, tipo, id_logro, mensaje)
                      VALUES ($1, 'LOGRO_DESBLOQUEADO', $2, 'Lo lograste')`;
    expect(await codigo(porLogro, [u, logro])).toBeUndefined();
    expect(await codigo(porLogro, [u, logro])).toBe(DUPLICADO);
    const porEtapa = `INSERT INTO gamificacion.celebracion
                        (id_usuario, tipo, id_etapa, mensaje)
                      VALUES ($1, 'CAMBIO_ETAPA', 'BROTE', 'Creciste')`;
    expect(await codigo(porEtapa, [u])).toBeUndefined();
    expect(await codigo(porEtapa, [u])).toBe(DUPLICADO);
  });

  it('admite un solo periodo de desactivación abierto', async () => {
    const u = await usuario();
    const sql =
      'INSERT INTO gamificacion.periodo_desactivacion (id_usuario) VALUES ($1)';
    expect(await codigo(sql, [u])).toBeUndefined();
    expect(await codigo(sql, [u])).toBe(DUPLICADO);
  });

  it('brisa_app escribe, pero en la bitácora solo inserta', async () => {
    const u = await unidad();
    await db.query('SET LOCAL ROLE brisa_app');
    expect(
      await codigo(
        `INSERT INTO gamificacion.bitacora (tipo_evento, id_usuario)
         VALUES ('AVANCE_CAPITULO', gen_random_uuid())`,
      ),
    ).toBeUndefined();
    for (const sql of [
      'UPDATE gamificacion.bitacora SET id_sesion = NULL',
      'DELETE FROM gamificacion.bitacora',
      'TRUNCATE gamificacion.bitacora',
    ]) {
      expect(await codigo(sql)).toBe(DENEGADO);
    }
    const c = await capitulo(901);
    expect(
      await codigo(
        `UPDATE gamificacion.capitulo SET orden_capitulo = 903
         WHERE id_capitulo = $1`,
        [c],
      ),
    ).toBeUndefined();
    expect(
      await codigo('DELETE FROM gamificacion.capitulo WHERE id_capitulo = $1', [
        c,
      ]),
    ).toBeUndefined();
    expect(await codigo(MAPEAR, [u.id, await capitulo(904)])).toBeUndefined();
  });

  it('ni el dueño de la tabla altera la bitácora', async () => {
    await db.query(
      `INSERT INTO gamificacion.bitacora (tipo_evento, id_usuario)
       VALUES ('AVANCE_CAPITULO', gen_random_uuid())`,
    );
    for (const sql of [
      'UPDATE gamificacion.bitacora SET id_sesion = NULL',
      'DELETE FROM gamificacion.bitacora',
      'TRUNCATE gamificacion.bitacora',
    ]) {
      expect(await codigo(sql)).toBe('GM403');
    }
  });

  it('las tablas futuras del esquema heredan los permisos de brisa_app', async () => {
    await db.query(
      'CREATE TABLE gamificacion.tabla_futura (id serial PRIMARY KEY)',
    );
    await db.query('SET LOCAL ROLE brisa_app');
    for (const sql of [
      'INSERT INTO gamificacion.tabla_futura DEFAULT VALUES',
      'UPDATE gamificacion.tabla_futura SET id = id',
      'DELETE FROM gamificacion.tabla_futura',
    ]) {
      expect(await codigo(sql)).toBeUndefined();
    }
  });

  it('el capítulo activo pertenece a la fase del perfil', async () => {
    const c = await capitulo(901);
    const sql = `INSERT INTO gamificacion.perfil_narrativo
                   (id_usuario, id_fase, id_capitulo_activo)
                 VALUES ($1, $2, $3)`;
    const u = await usuario();
    expect(await codigo(sql, [u, 'CIERRE', c])).toBe('23503');
    expect(await codigo(sql, [u, 'CIERRE', null])).toBe(REGLA);
    expect(await codigo(sql, [u, 'INICIO', c])).toBeUndefined();
  });

  it('no publica un texto de Brisa sin aprobar ni textos en blanco', async () => {
    const sql = `INSERT INTO gamificacion.texto_brisa
                   (situacion, tono, canal, texto, estado, resultado_validacion, creado_por)
                 VALUES ('BIENVENIDA', 'CALIDO', 'APP', $1, $2, $3, gen_random_uuid())`;
    expect(await codigo(sql, ['Hola', 'PUBLICADO', null])).toBe(REGLA);
    expect(await codigo(sql, ['Hola', 'PUBLICADO', 'RECHAZADO_TONO'])).toBe(
      REGLA,
    );
    expect(await codigo(sql, ['\n\t', 'BORRADOR', null])).toBe(REGLA);
    expect(
      await codigo(sql, ['Hola', 'PUBLICADO', 'APROBADO']),
    ).toBeUndefined();
  });

  it('brisa_rw puede mapear sin permisos propios sobre M-04', async () => {
    const u = await unidad();
    const c = await capitulo(901);
    await db.query('SET LOCAL ROLE brisa_rw');
    expect(await codigo(MAPEAR, [u.id, c])).toBeUndefined();
  });

  it.each([
    ['fase_narrativa_enum', FaseNarrativa],
    ['etapa_brisa_enum', EtapaBrisa],
    ['expresion_brisa_enum', ExpresionBrisa],
    ['estado_capitulo_enum', EstadoCapitulo],
    ['tipo_recurso_brisa_enum', TipoRecursoBrisa],
    ['estado_recurso_brisa_enum', EstadoRecursoBrisa],
    ['situacion_voz_enum', SituacionVoz],
    ['tono_voz_enum', TonoVoz],
    ['canal_texto_enum', CanalTexto],
    ['resultado_validacion_lenguaje_enum', ResultadoValidacionLenguaje],
    ['estado_logro_enum', EstadoLogro],
    ['condicion_logro_enum', CondicionLogro],
    ['estado_mapeo_enum', EstadoMapeo],
    ['estado_perfil_enum', EstadoPerfil],
    ['tipo_celebracion_enum', TipoCelebracion],
    ['estado_presentacion_enum', EstadoPresentacion],
    ['tipo_interaccion_enum', TipoInteraccion],
    ['tipo_evento_narrativo_enum', TipoEventoNarrativo],
    ['estado_agregacion_enum', EstadoAgregacion],
  ])(
    '%s coincide con el enum de dominio y su orden',
    async (nombre, enumTs) => {
      const valores = await uno<string[]>(
        `SELECT array_agg(enumlabel::text ORDER BY enumsortorder)
       FROM pg_enum WHERE enumtypid = ('gamificacion.' || $1)::regtype`,
        [nombre],
      );
      expect(valores).toEqual(Object.values(enumTs));
    },
  );
});
