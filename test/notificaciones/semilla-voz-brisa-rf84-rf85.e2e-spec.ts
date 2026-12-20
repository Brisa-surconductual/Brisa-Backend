import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import {
  MOMENTOS_ENTREGA,
  TIPOS_MENSAJE,
} from '../../src/modules/notificaciones/domain/mensajes.types';

/**
 * RF-84 y RF-85: ejecuta la migración de la semilla contra una base DESECHABLE
 * brisa_rf84_* recién migrada en 127.0.0.1 (borra usuarios, mensajes y
 * términos):
 * RF84_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:<puerto>/brisa_rf84_<x>
 */
const urlPruebas = process.env.RF84_TEST_DATABASE_URL;
const describir = urlPruebas ? describe : describe.skip;

const migracion = readFileSync(
  join(
    __dirname,
    '../../prisma/migrations/20261219140000_notificaciones_mensajes_voz_brisa_rf84_rf85/migration.sql',
  ),
  'utf8',
);

const INICIALES = [
  'vape',
  'vapes',
  'vapeo',
  'vapear',
  'vapeando',
  'vapeador',
  'vaper',
  'vapers',
  'cigarrillo',
  'cigarrillos',
  'cigarro',
  'fumar',
  'fumando',
  'nicotina',
  'pod',
  'pods',
];
const TERMINOS_SEMILLA = 68;

type Termino = { normalizado: string; termino: string; posicion: number };
type Mensaje = {
  id_mensaje: string;
  tipo: string;
  estado: string;
  momentos: string[];
  validado_en: Date | null;
  creado_por: string;
  actualizado_por: string;
  rol: string;
};

describir('RF-84 y RF-85: migración de la semilla con PostgreSQL', () => {
  jest.setTimeout(60_000);
  let db: Client;
  let desechable = false;
  let avisos: string[] = [];

  const conectar = async () => {
    const cliente = new Client({ connectionString: urlPruebas });
    await cliente.connect();
    return cliente;
  };
  const terminos = async () =>
    (
      await db.query<Termino>(
        `SELECT normalizado, termino, posicion
           FROM notificaciones.terminos_restringidos ORDER BY posicion`,
      )
    ).rows;
  const mensajes = async () =>
    (
      await db.query<Mensaje>(
        `SELECT m.id_mensaje, m.tipo::text, m.estado::text,
                m.momentos::text[] AS momentos, m.validado_en,
                m.creado_por, m.actualizado_por, u.rol::text
           FROM notificaciones.mensajes_notificacion m
           JOIN usuario.usuarios u ON u.id_usuario = m.creado_por
          ORDER BY m.tipo`,
      )
    ).rows;
  const sembrarTerminos = async (filas: Termino[]) => {
    for (const { normalizado, termino, posicion } of filas)
      await db.query(
        `INSERT INTO notificaciones.terminos_restringidos
           (normalizado, termino, posicion) VALUES ($1, $2, $3)`,
        [normalizado, termino, posicion],
      );
  };
  const crearUsuario = async (
    rol: string,
    estado: 'ACTIVA' | 'INACTIVA',
    registro: string,
  ) => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO usuario.usuarios
         (id_usuario, correo_electronico, contrasena_hash, rol,
          estado_cuenta, fecha_registro)
       VALUES ($1, $2, 'fixture-rf84', $3::usuario.rol_enum, $4, $5)`,
      [id, `${id}@example.invalid`, rol, estado, registro],
    );
    return id;
  };
  const limpiar = async () => {
    await db.query('DELETE FROM notificaciones.mensajes_notificacion');
    await db.query('DELETE FROM notificaciones.terminos_restringidos');
    await db.query('DELETE FROM usuario.usuarios');
  };

  beforeAll(async () => {
    const url = new URL(urlPruebas!);
    if (
      url.hostname !== '127.0.0.1' ||
      url.search !== '' ||
      !/^\/brisa_rf84_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'RF-84 requiere una base desechable brisa_rf84_* recién migrada en 127.0.0.1.',
      );
    }
    db = await conectar();
    db.on('notice', ({ message }) => {
      if (message?.startsWith('RF-84')) avisos.push(message);
    });
    const { rows } = await db.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM usuario.usuarios',
    );
    if (rows[0].total > 0)
      throw new Error('La base de RF-84 ya tiene usuarios: no es desechable.');
    desechable = true;
  });

  beforeEach(async () => {
    // Por si la prueba anterior dejó la transacción de la migración abortada.
    await db.query('ROLLBACK');
    await limpiar();
    await sembrarTerminos(
      INICIALES.map((t, i) => ({
        normalizado: t,
        termino: t,
        posicion: i + 1,
      })),
    );
    avisos = [];
  });

  afterAll(async () => {
    // Deja la base sin usuarios para poder repetir la prueba.
    if (desechable) {
      await db.query('ROLLBACK');
      await limpiar();
    }
    await db?.end();
  });

  it('sin administrativo ni coordinador agrega términos, ningún mensaje y avisa', async () => {
    await crearUsuario('ESTUDIANTE', 'ACTIVA', '2026-01-01');

    await db.query(migracion);

    expect(await mensajes()).toEqual([]);
    expect(await terminos()).toHaveLength(INICIALES.length + TERMINOS_SEMILLA);
    expect(avisos).toEqual([expect.stringContaining('RF-84: no hay usuario')]);
  });

  it('crea un mensaje activo y validado por tipo, en los cuatro momentos', async () => {
    await crearUsuario('ESTUDIANTE', 'ACTIVA', '2025-01-01');
    await crearUsuario('ADMINISTRATIVO', 'INACTIVA', '2025-02-01');
    const autor = await crearUsuario('COORDINADOR_PSI', 'ACTIVA', '2026-01-01');

    await db.query(migracion);

    const filas = await mensajes();
    expect(filas).toHaveLength(TIPOS_MENSAJE.length);
    for (const fila of filas) {
      expect(fila.estado).toBe('ACTIVO');
      expect(fila.validado_en).toBeInstanceOf(Date);
      expect(fila.creado_por).toBe(autor);
      expect(fila.actualizado_por).toBe(autor);
      expect(fila.rol).toBe('COORDINADOR_PSI');
    }
    const cobertura = filas.flatMap((f) =>
      f.momentos.map((momento) => `${f.tipo}/${momento}`),
    );
    expect(cobertura.sort()).toEqual(
      TIPOS_MENSAJE.flatMap((tipo) =>
        MOMENTOS_ENTREGA.map((momento) => `${tipo}/${momento}`),
      ).sort(),
    );
    expect(avisos).toEqual([]);
  });

  it('numera los términos nuevos a continuación de la lista inicial', async () => {
    await db.query(migracion);

    const lista = await terminos();
    expect(lista.map((t) => t.posicion)).toEqual(lista.map((_, i) => i + 1));
    expect(lista.slice(0, INICIALES.length).map((t) => t.termino)).toEqual(
      INICIALES,
    );
    expect(lista).toHaveLength(INICIALES.length + TERMINOS_SEMILLA);
    expect(lista[INICIALES.length].termino).toBe('vapeado');
    expect(lista.at(-1)?.termino).toBe('te olvidaste');
  });

  it('no reordena ni duplica una lista ya editada', async () => {
    const editada = [
      { normalizado: 'propio', termino: 'Propio', posicion: 3 },
      { normalizado: 'recaida', termino: 'Recaida', posicion: 7 },
      { normalizado: 'vape', termino: 'VAPE', posicion: 20 },
    ];
    await db.query('DELETE FROM notificaciones.terminos_restringidos');
    await sembrarTerminos(editada);

    await db.query(migracion);

    const lista = await terminos();
    expect(lista.slice(0, editada.length)).toEqual(editada);
    // 'recaida' ya estaba: entran 67, seguidos desde la posición 21.
    const nuevos = lista.slice(editada.length);
    expect(nuevos.map((t) => t.posicion)).toEqual(
      Array.from({ length: TERMINOS_SEMILLA - 1 }, (_, i) => 21 + i),
    );
    expect(new Set(lista.map((t) => t.normalizado)).size).toBe(lista.length);
  });

  it('se puede aplicar dos veces sin cambiar nada', async () => {
    await crearUsuario('ADMINISTRATIVO', 'ACTIVA', '2026-01-01');
    await db.query(migracion);
    const antes = [await terminos(), await mensajes()];

    await db.query(migracion);

    expect([await terminos(), await mensajes()]).toEqual(antes);
  });

  it('espera el candado de la lista antes de escribir', async () => {
    await crearUsuario('ADMINISTRATIVO', 'ACTIVA', '2026-01-01');
    const aplicacion = await conectar();
    try {
      await aplicacion.query('BEGIN');
      await aplicacion.query(
        'SELECT unica FROM notificaciones.configuracion_terminos FOR SHARE',
      );
      const { rows } = await db.query<{ pid: number }>(
        'SELECT pg_backend_pid() AS pid',
      );
      const enCurso = db.query(migracion);

      let bloqueada = false;
      for (let i = 0; i < 100 && !bloqueada; i++) {
        await new Promise((listo) => setTimeout(listo, 50));
        const estado = await aplicacion.query<{ espera: string | null }>(
          `SELECT wait_event_type AS espera
             FROM pg_stat_get_activity($1::int)`,
          [rows[0].pid],
        );
        bloqueada = estado.rows[0]?.espera === 'Lock';
      }
      const escrituras = await aplicacion.query(
        `SELECT relation::regclass::text FROM pg_locks
          WHERE pid = $1 AND mode = 'RowExclusiveLock'
            AND relation IN (
              'notificaciones.terminos_restringidos'::regclass,
              'notificaciones.mensajes_notificacion'::regclass)`,
        [rows[0].pid],
      );
      await aplicacion.query('COMMIT');
      await enCurso;

      expect(bloqueada).toBe(true);
      expect(escrituras.rows).toEqual([]);
      expect(await mensajes()).toHaveLength(TIPOS_MENSAJE.length);
    } finally {
      await aplicacion.end();
    }
  });
});
