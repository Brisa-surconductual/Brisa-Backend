import { instalarFiltroGlobalDeBrisa } from '../../../../../test/support/excepciones-http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { Client } from 'pg';
import request from 'supertest';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { AdministrativoModule } from '../../administrativo.module';
import { BitacoraRepository } from '../../application/ports/auditoria.port';
import { DiarioAdministrativoRepository } from '../../domain/repositories/diario-administrativo.repository';
import { PrismaDiarioAdministrativoRepository } from '../../infrastructure/persistence/prisma-diario-administrativo.repository';

const url = process.env.DIARIO_ADMIN_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
const cookieName = 'brisa_diario_admin_test';

jest.setTimeout(60_000);

conPostgres('RF-48 y RF-52 con sesión HTTP y PostgreSQL', () => {
  let sql: Client;
  let app: INestApplication;
  let consentimiento: string;
  let admin: { id: string; idSesion: string; cookie: string };
  let diario: DiarioAdministrativoRepository;
  const claves = ['DATABASE_URL', 'SESSION_COOKIE_NAME'];
  const originales = claves.map((clave) => process.env[clave]);

  beforeAll(async () => {
    if (!url) throw new Error('Falta la conexión de pruebas.');
    const destino = new URL(url);
    if (
      destino.hostname !== '127.0.0.1' ||
      destino.pathname !== '/brisa_diario_admin'
    ) {
      throw new Error(
        'La integración requiere PostgreSQL local de diario administrativo.',
      );
    }
    process.env.DATABASE_URL = url;
    process.env.SESSION_COOKIE_NAME = cookieName;
    sql = new Client({ connectionString: url });
    await sql.connect();
    const documento = await sql.query<{ id_consentimiento: string }>(
      `
      INSERT INTO usuario.consentimientos (version_consentimiento, url_contenido, titulo, vigente)
      VALUES ($1, 'https://example.test/diario-admin', 'Consentimiento de prueba', true)
      RETURNING id_consentimiento
    `,
      ['rf52-' + randomUUID().slice(0, 8)],
    );
    consentimiento = documento.rows[0].id_consentimiento;
    admin = await crearSesion(Rol.ADMINISTRATIVO);

    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        AdministrativoModule,
      ],
    }).compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    diario = app.get(DiarioAdministrativoRepository);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await app?.close();
    await sql?.end();
    claves.forEach((clave, i) => {
      const valor = originales[i];
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    });
  });

  async function crearUsuario(rol: Rol = Rol.ESTUDIANTE) {
    const id = randomUUID();
    await sql.query(
      `
      INSERT INTO usuario.usuarios
        (id_usuario, correo_electronico, contrasena_hash, rol, estado_registro,
         consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
      VALUES ($1, $2, $3, $4, 'REGISTRO_COMPLETO', true, true, $5)
    `,
      [id, id + '@example.test', randomUUID(), rol, consentimiento],
    );
    return id;
  }

  async function crearSesion(rol: Rol, alcance = 'COMPLETA') {
    const id = await crearUsuario(rol);
    const token = randomBytes(32).toString('hex');
    const hash = createHash('sha256').update(token).digest('hex');
    const sesion = await sql.query<{ id_sesion: string }>(
      `
      INSERT INTO usuario.sesiones (id_usuario, alcance_sesion, token_hash, csrf_token_hash)
      VALUES ($1, $2, $3, $4) RETURNING id_sesion
    `,
      [id, alcance, hash, randomBytes(32).toString('hex')],
    );
    return {
      id,
      idSesion: sesion.rows[0].id_sesion,
      cookie: `${cookieName}=${token}`,
    };
  }

  async function crearParticipante() {
    const id = await crearUsuario();
    const codigo = await sql.query<{ codigo: string }>(
      `
      SELECT administrativo.fn_obtener_codigo_participante($1::uuid) AS codigo
    `,
      [id],
    );
    return { id, codigo: codigo.rows[0].codigo };
  }

  async function registrarEntrada(
    id: string,
    texto: string,
    nivel: number | null,
  ) {
    const entrada = await sql.query<{
      id_entrada: string;
      fecha_hora_registro: Date;
    }>(
      `
      SELECT id_entrada, fecha_hora_registro
      FROM diario.registrar_entrada($1::uuid, $2, 'NEUTRO', $3::smallint, $3::smallint IS NULL)
    `,
      [id, texto, nivel],
    );
    return entrada.rows[0];
  }

  function ruta(codigo: string) {
    return `/admin/participantes/${codigo}/diario`;
  }

  function cliente() {
    return request(app.getHttpServer() as Server);
  }

  function consultar(codigo: string, query = '') {
    return cliente()
      .get(ruta(codigo) + query)
      .set('Cookie', admin.cookie);
  }

  async function auditorias(codigo: string) {
    const filas = await sql.query<{
      id_usuario_administrativo: string;
      id_sesion: string;
      id_participante: string | null;
      estado_accion: string;
      registrado_diferido: boolean;
      detalle: Record<string, unknown>;
    }>(
      `
      SELECT id_usuario_administrativo, id_sesion, id_participante,
             estado_accion, registrado_diferido, detalle
      FROM administrativo.bitacora_auditoria
      WHERE accion = 'CONSULTA_DIARIO' AND detalle->>'codigo_participante' = $1
      ORDER BY marca_temporal
    `,
      [codigo],
    );
    return filas.rows;
  }

  it('audita antes de leer y devuelve una página seudonimizada, con texto y sin campos de identidad', async () => {
    const participante = await crearParticipante();
    const otraPersona = await crearParticipante();
    await registrarEntrada(otraPersona.id, 'Entrada de otro participante', 5);
    const anterior = await registrarEntrada(
      participante.id,
      'Tengo más energía',
      3,
    );
    const reciente = await registrarEntrada(
      participante.id,
      'Escribí con calma',
      null,
    );

    const original = new PrismaDiarioAdministrativoRepository();
    jest
      .spyOn(diario, 'listar')
      .mockImplementation(async (tx, codigo, pagina) => {
        const [registro] = await tx.$queryRaw<
          { actor: string; estado: string; aislamiento: string }[]
        >`
        SELECT id_usuario_administrativo AS actor, estado_accion::text AS estado,
               current_setting('transaction_isolation') AS aislamiento
        FROM administrativo.bitacora_auditoria
        WHERE accion = 'CONSULTA_DIARIO' AND id_participante = ${participante.id}::uuid
      `;
        expect(registro).toEqual({
          actor: admin.id,
          estado: 'EXITOSA',
          aislamiento: 'repeatable read',
        });
        return original.listar(tx, codigo, pagina);
      });
    const primera = await consultar(
      participante.codigo.toLowerCase(),
      '?limit=1',
    ).expect(200);
    expect(primera.headers['cache-control']).toBe('no-store');
    expect(primera.body).toEqual({
      codigo_participante: participante.codigo,
      items: [
        {
          id_entrada: reciente.id_entrada,
          estado_emocional: 'Neutro',
          codigo_estado: 'NEUTRO',
          nivel_deseo_consumo: null,
          deseo_no_seguro: true,
          fecha_hora_registro: reciente.fecha_hora_registro.toISOString(),
          contenido_texto: 'Escribí con calma',
          conteo_palabras: 3,
        },
      ],
      total: 2,
      offset: 0,
      limit: 1,
    });
    expect(await auditorias(participante.codigo)).toEqual([
      expect.objectContaining({
        id_usuario_administrativo: admin.id,
        id_sesion: admin.idSesion,
        id_participante: participante.id,
        estado_accion: 'EXITOSA',
        registrado_diferido: false,
        detalle: {
          codigo_participante: participante.codigo,
          finalidad_acceso: 'ANALISIS_ADMINISTRATIVO',
          tipo_contenido: 'TEXTO_COMPLETO',
          modulo_origen: 'M08',
          offset: 0,
          limit: 1,
          fecha_inicio: null,
          fecha_fin: null,
          codigo_estado: null,
        },
      }),
    ]);

    jest.restoreAllMocks();
    const segunda = await consultar(
      participante.codigo,
      '?offset=1&limit=1',
    ).expect(200);
    expect(segunda.body).toMatchObject({
      total: 2,
      items: [
        {
          id_entrada: anterior.id_entrada,
          nivel_deseo_consumo: 3,
          deseo_no_seguro: false,
        },
      ],
    });
    await consultar(participante.codigo, '?offset=3&limit=2').expect(200, {
      codigo_participante: participante.codigo,
      items: [],
      total: 2,
      offset: 3,
      limit: 2,
    });
  });

  it('distingue un diario vacío autorizado de una consulta denegada', async () => {
    const participante = await crearParticipante();
    await consultar(participante.codigo).expect(200, {
      codigo_participante: participante.codigo,
      items: [],
      total: 0,
      offset: 0,
      limit: 20,
    });
  });

  it('devuelve un 404 idéntico para código inexistente y consentimiento revocado', async () => {
    const participante = await crearParticipante();
    await registrarEntrada(
      participante.id,
      'Texto del participante revocado',
      3,
    );
    await sql.query(
      'UPDATE usuario.usuarios SET consentimiento_aceptado = false WHERE id_usuario = $1',
      [participante.id],
    );
    const inexistente = 'P-' + randomUUID().slice(0, 12).toUpperCase();
    const noDisponible = {
      status: 404,
      codigo: 'PARTICIPANTE_NO_DISPONIBLE',
      mensaje: 'El participante no está disponible.',
    };
    const leer = jest.spyOn(diario, 'listar');
    await consultar(participante.codigo).expect(404, noDisponible);
    await consultar(inexistente).expect(404, noDisponible);
    expect(leer).not.toHaveBeenCalled();
    const denegada = await auditorias(participante.codigo);
    expect(denegada).toHaveLength(1);
    expect(denegada).toMatchObject([
      {
        id_participante: participante.id,
        estado_accion: 'DENEGADA',
        detalle: { motivo: 'CONSENTIMIENTO_NO_VIGENTE' },
      },
    ]);
    const ausente = await auditorias(inexistente);
    expect(ausente).toHaveLength(1);
    expect(ausente).toMatchObject([
      {
        id_participante: null,
        estado_accion: 'DENEGADA',
        detalle: { motivo: 'PARTICIPANTE_INEXISTENTE' },
      },
    ]);
  });

  it('autoriza a coordinación de psicología con sesión completa', async () => {
    const participante = await crearParticipante();
    await registrarEntrada(participante.id, 'Lectura de coordinación', 2);
    const coordinacion = await crearSesion(Rol.COORDINADOR_PSI);
    const respuesta = await cliente()
      .get(ruta(participante.codigo))
      .set('Cookie', coordinacion.cookie)
      .expect(200);
    expect(respuesta.body).toMatchObject({
      total: 1,
      items: [{ contenido_texto: 'Lectura de coordinación' }],
    });
    expect(await auditorias(participante.codigo)).toEqual([
      expect.objectContaining({
        id_usuario_administrativo: coordinacion.id,
        estado_accion: 'EXITOSA',
      }),
    ]);
  });

  it('deniega estudiantes y sesiones limitadas de administración y coordinación antes de consultar datos', async () => {
    const participante = await crearParticipante();
    const estudiante = await crearSesion(Rol.ESTUDIANTE);
    const coordinacion = await crearSesion(Rol.COORDINADOR_PSI, 'LIMITADA');
    const limitada = await crearSesion(Rol.ADMINISTRATIVO, 'LIMITADA');
    const buscar = jest.spyOn(diario, 'buscarParticipante');
    for (const sesion of [estudiante, coordinacion, limitada]) {
      await cliente()
        .get(ruta(participante.codigo) + '?limit=invalido')
        .set('Cookie', sesion.cookie)
        .expect(403, {
          status: 403,
          codigo: 'ACCESO_DENEGADO',
          mensaje: 'No tiene permiso para consultar esta información.',
        });
    }
    await cliente().get(ruta(participante.codigo)).expect(401);
    expect(buscar).not.toHaveBeenCalled();
    expect(await auditorias(participante.codigo)).toHaveLength(3);
  });

  it('rechaza identificadores directos, filtros ajenos al contrato, filtros y paginaciones inválidas', async () => {
    const participante = await crearParticipante();
    const buscar = jest.spyOn(diario, 'buscarParticipante');
    const invalida = {
      status: 400,
      codigo: 'PARAMETRO_INVALIDO',
      mensaje: 'Los parámetros de la consulta del diario no son válidos.',
    };
    await consultar(participante.id).expect(400, invalida);
    for (const query of [
      '?id_usuario=' + participante.id,
      '?limit=101',
      '?offset=-1',
      '?offset=9007199254740992',
      '?limit=1&limit=2',
      '?fecha_inicio=2026-02-30',
      '?fecha_inicio=2026-12-08&fecha_fin=2026-12-07',
      '?codigo_estado=NEUTRO&codigo_estado=ANSIOSO',
      '?codigo_estado=NO_EXISTE_EN_CATALOGO',
    ]) {
      await consultar(participante.codigo, query).expect(400, invalida);
    }
    expect(buscar).not.toHaveBeenCalled();
    expect(await auditorias(participante.codigo)).toEqual([]);
  });

  it('filtra por día de Colombia y estado, y cuenta el total sobre el conjunto filtrado', async () => {
    const participante = await crearParticipante();
    const primera = await registrarEntrada(participante.id, 'Primera', 2);
    const segunda = await registrarEntrada(participante.id, 'Segunda', 4);
    const [{ hoy, ayer }] = (
      await sql.query<{ hoy: string; ayer: string }>(`
        SELECT to_char((now() AT TIME ZONE 'America/Bogota')::date, 'YYYY-MM-DD') AS hoy,
               to_char((now() AT TIME ZONE 'America/Bogota')::date - 1, 'YYYY-MM-DD') AS ayer
      `)
    ).rows;
    const hoyCompleto = await consultar(
      participante.codigo,
      `?fecha_inicio=${hoy}&fecha_fin=${hoy}&codigo_estado=NEUTRO&limit=1`,
    ).expect(200);
    expect(hoyCompleto.body).toMatchObject({
      total: 2,
      offset: 0,
      limit: 1,
      items: [{ id_entrada: segunda.id_entrada }],
    });
    expect(Object.keys(hoyCompleto.body as object).sort()).toEqual([
      'codigo_participante',
      'items',
      'limit',
      'offset',
      'total',
    ]);
    await consultar(participante.codigo, `?offset=1&fecha_inicio=${hoy}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          total: 2,
          items: [{ id_entrada: primera.id_entrada }],
        }),
      );
    await consultar(participante.codigo, `?fecha_fin=${ayer}`).expect(200, {
      codigo_participante: participante.codigo,
      items: [],
      total: 0,
      offset: 0,
      limit: 20,
    });
    const [auditoria] = (await auditorias(participante.codigo)).slice(0, 1);
    expect(auditoria.detalle).toMatchObject({
      fecha_inicio: hoy,
      fecha_fin: hoy,
      codigo_estado: 'NEUTRO',
      offset: 0,
      limit: 1,
    });
  });

  it('ante un fallo real de auditoría devuelve error y ni siquiera ejecuta la lectura del diario', async () => {
    const participante = await crearParticipante();
    await registrarEntrada(
      participante.id,
      'Contenido protegido por la auditoría',
      3,
    );
    const leer = jest.spyOn(diario, 'listar');
    await sql.query(`
      CREATE FUNCTION public.rf52_rechazar_auditoria() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'Fallo de bitácora simulado';
      END $$;
      CREATE TRIGGER rf52_fallo_auditoria BEFORE INSERT ON administrativo.bitacora_auditoria
      FOR EACH ROW WHEN (NEW.accion = 'CONSULTA_DIARIO') EXECUTE FUNCTION public.rf52_rechazar_auditoria();
    `);
    try {
      const fallo = await consultar(participante.codigo).expect(500);
      expect(fallo.body).toMatchObject({ codigo: 'ERROR_REGISTRO_AUDITORIA' });
      expect(JSON.stringify(fallo.body)).not.toContain('contenido_texto');
      expect(leer).not.toHaveBeenCalled();
      expect(await auditorias(participante.codigo)).toEqual([]);
    } finally {
      await sql.query(`
        DROP TRIGGER rf52_fallo_auditoria ON administrativo.bitacora_auditoria;
        DROP FUNCTION public.rf52_rechazar_auditoria();
      `);
    }
  });

  it('revierte el registro exitoso y deja una auditoría fallida si la vista no se puede leer', async () => {
    const participante = await crearParticipante();
    await sql.query(
      'ALTER VIEW diario.vw_entradas_administrativo RENAME TO rf52_vista_fixture',
    );
    try {
      await consultar(participante.codigo).expect(503, {
        status: 503,
        codigo: 'DIARIO_CONSULTA_NO_DISPONIBLE',
        mensaje: 'No fue posible consultar el diario en este momento.',
      });
      expect(await auditorias(participante.codigo)).toEqual([
        expect.objectContaining({
          id_participante: participante.id,
          estado_accion: 'FALLIDA',
        }),
      ]);
    } finally {
      await sql.query(
        'ALTER VIEW diario.rf52_vista_fixture RENAME TO vw_entradas_administrativo',
      );
    }
  });

  it('protege la ruta de escrituras y verifica que el rol dev_backend pueda leer la vista tras migrar', async () => {
    const participante = await crearParticipante();
    await registrarEntrada(participante.id, 'El diario permanece intacto', 2);
    for (const metodo of ['patch', 'delete'] as const) {
      const intento = await cliente()
        [metodo](ruta(participante.codigo))
        .set('Cookie', admin.cookie)
        .expect(403);
      expect(intento.body).toMatchObject({ codigo: 'ESCRITURA_NO_PERMITIDA' });
    }
    const bitacora = app.get(BitacoraRepository);
    await bitacora.enTransaccion(async (tx) => {
      await tx.$executeRaw`SET LOCAL ROLE dev_backend`;
      const meta = await diario.buscarParticipante(tx, participante.codigo);
      expect(meta).toEqual({
        idParticipante: participante.id,
        consentimientoVigente: true,
      });
      const pagina = await diario.listar(tx, participante.codigo, {
        offset: 0,
        limit: 20,
        fecha_inicio: null,
        fecha_fin: null,
        codigo_estado: null,
      });
      expect(pagina).toMatchObject({
        items: [{ contenido_texto: 'El diario permanece intacto' }],
        total: 1,
      });
    });
  });
});
