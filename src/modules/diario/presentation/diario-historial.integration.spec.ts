import { instalarFiltroGlobalDeBrisa } from '../../../../test/support/excepciones-http';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { INestApplication, Logger } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { Client } from 'pg';
import request from 'supertest';
import { PrismaService } from '../../../../prisma/prisma.service';
import { BcryptPasswordHasher } from '../../usuarios/infrastructure/security/bycrptPassword';
import { DiarioModule } from '../diario.module';
import { DiarioRegistroModule } from '../diario-registro.module';

const url = process.env.DIARIO_HISTORIAL_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
const rutaHistorial = '/diario/entradas';
const rutaConsentimiento = '/usuarios/actualizar-consentimiento';
const entrada = {
  contenido_texto: 'Una entrada de prueba',
  codigo_estado: 'NEUTRO',
  nivel_deseo_consumo: 3,
  deseo_no_seguro: false,
};

jest.setTimeout(60_000);

conPostgres('RF-47, RF-48 y RF-52 con sesión HTTP y PostgreSQL', () => {
  let app: INestApplication;
  let sql: Client;
  let contrasenaHash: string;
  const contrasena = randomBytes(18).toString('hex');
  const databaseOriginal = process.env.DATABASE_URL;

  beforeAll(async () => {
    if (!url) throw new Error('Falta la conexión de pruebas.');
    const conexion = new URL(url);
    if (
      conexion.hostname !== '127.0.0.1' ||
      conexion.pathname !== '/brisa_diario_rf47_rf52'
    ) {
      throw new Error('Se requiere la base temporal de RF-47 y RF-52.');
    }
    sql = new Client({ connectionString: url });
    await sql.connect();
    conexion.searchParams.set('options', '-c role=dev_backend -c timezone=UTC');
    process.env.DATABASE_URL = conexion.toString();
    contrasenaHash = await new BcryptPasswordHasher().hash(contrasena);

    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        DiarioModule,
        DiarioRegistroModule,
      ],
    }).compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    app.use(cookieParser());
    await app.init();
    const roles = await app.get(PrismaService).$queryRaw<
      { rol: string }[]
    >`SELECT current_user AS rol`;
    expect(roles).toEqual([{ rol: 'dev_backend' }]);
  });

  afterAll(async () => {
    await app?.close();
    await sql?.end();
    if (databaseOriginal === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = databaseOriginal;
  });

  async function documento() {
    const { rows } = await sql.query<{ id_consentimiento: string }>(
      `INSERT INTO usuario.consentimientos
         (version_consentimiento, url_contenido, titulo, vigente)
       VALUES ($1, 'https://example.test/rf52', 'Documento de prueba', true)
       RETURNING id_consentimiento`,
      [randomBytes(8).toString('hex')],
    );
    return rows[0].id_consentimiento;
  }

  async function crearEstudiante(idConsentimiento: string | null) {
    const id = randomUUID();
    const correo = `${id}@example.test`;
    await sql.query(
      `INSERT INTO usuario.usuarios
         (id_usuario, correo_electronico, contrasena_hash, estado_registro,
          consentimiento_aceptado, registro_consumo_aceptado, id_consentimiento)
       VALUES ($1,$2,$3,'REGISTRO_COMPLETO',$4,$4,$5)`,
      [
        id,
        correo,
        contrasenaHash,
        idConsentimiento ? true : null,
        idConsentimiento,
      ],
    );
    return { id, correo };
  }

  function navegador() {
    return request.agent(app.getHttpServer() as Server);
  }

  async function iniciar(
    agente: ReturnType<typeof navegador>,
    correoElectronico: string,
  ) {
    const respuesta = await agente
      .post('/usuarios/iniciar-sesion')
      .send({ correoElectronico, contrasena })
      .expect(200);
    return respuesta.body as {
      alcance: string;
      estadoRegistro: string;
      siguienteAccion: string;
      csrfToken: string;
    };
  }

  it('inicia una sesión limitada sin consentimiento y permite solo la lectura propia', async () => {
    const estudiante = await crearEstudiante(null);
    const agente = navegador();
    const sesion = await iniciar(agente, estudiante.correo);
    const estadoPendiente = {
      alcance: 'LIMITADA',
      estadoRegistro: 'PENDIENTE_CONSENTIMIENTO',
    };
    expect(sesion).toMatchObject({
      ...estadoPendiente,
      siguienteAccion: 'COMPLETAR_CONSENTIMIENTO',
    });
    const actual = await agente.get('/usuarios/sesion/actual').expect(200);
    expect(actual.body).toMatchObject(estadoPendiente);
    const historial = await agente.get(rutaHistorial).expect(200);
    expect(historial.body).toMatchObject({ items: [], total: 0, limit: 20 });
    const escritura = await agente
      .post(rutaHistorial)
      .set('X-CSRF-Token', (actual.body as { csrfToken: string }).csrfToken)
      .send(entrada)
      .expect(403);
    expect(escritura.body).toHaveProperty(
      'codigo',
      'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
    );
    const eventos = await sql.query(
      'SELECT id_evento FROM diario.eventos_entrada WHERE id_usuario = $1',
      [estudiante.id],
    );
    expect(eventos.rows).toEqual([]);
  });

  it('lee entradas propias con consentimiento vencido y registra la denegación con dev_backend', async () => {
    const anterior = await documento();
    const titular = await crearEstudiante(anterior);
    const otro = await crearEstudiante(anterior);
    const agente = navegador();
    const activa = await iniciar(agente, titular.correo);
    expect(activa.alcance).toBe('COMPLETA');
    const registrada = await agente
      .post(rutaHistorial)
      .set('X-CSRF-Token', activa.csrfToken)
      .send(entrada)
      .expect(201);
    const idEntrada = (registrada.body as { id_entrada: string }).id_entrada;
    const evento = await sql.query(
      'SELECT id_entrada FROM diario.eventos_entrada WHERE id_usuario = $1',
      [titular.id],
    );
    expect(evento.rows).toEqual([{ id_entrada: idEntrada }]);

    await documento();
    const sesion = await iniciar(agente, titular.correo);
    expect(sesion.alcance).toBe('LIMITADA');
    const historial = await agente.get(rutaHistorial).expect(200);
    expect(historial.body).toMatchObject({
      items: [
        { id_entrada: idEntrada, contenido_texto: entrada.contenido_texto },
      ],
      total: 1,
    });
    const denegada = await agente
      .get(rutaHistorial)
      .query({ id_usuario: otro.id })
      .expect(403);
    expect(denegada.body).toHaveProperty(
      'codigo',
      'DIARIO_ACCESO_NO_PERMITIDO',
    );
    expect(denegada.body).not.toHaveProperty('items');
    const bitacora = await sql.query<{
      id_actor: string;
      id_usuario: string;
      rol_actor: string;
      detalle: { modulo: string };
      fecha_evento: Date;
    }>(
      `SELECT id_actor, id_usuario, rol_actor, detalle, fecha_evento
       FROM diario.auditoria_entradas
       WHERE tipo_evento = 'INTENTO_ACCESO_AJENO' AND id_actor = $1`,
      [titular.id],
    );
    expect(bitacora.rows).toMatchObject([
      {
        id_actor: titular.id,
        id_usuario: otro.id,
        rol_actor: 'ESTUDIANTE',
        detalle: { modulo: 'M-02' },
      },
    ]);
    expect(bitacora.rows[0].fecha_evento).toBeInstanceOf(Date);

    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    try {
      await sql.query(
        'REVOKE INSERT ON diario.auditoria_entradas FROM dev_backend',
      );
      await agente
        .get(rutaHistorial)
        .query({ id_usuario: otro.id })
        .expect(403)
        .expect(denegada.body as object);
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('No se pudo auditar el acceso denegado'),
      );
    } finally {
      await sql.query(
        'GRANT INSERT ON diario.auditoria_entradas TO dev_backend',
      );
      log.mockRestore();
    }
  });

  it.each([true, false])(
    'registra la aceptación vigente y respeta el alcance de la sesión (línea base: %s)',
    async (conLineaBase) => {
      const anterior = await documento();
      const estudiante = await crearEstudiante(anterior);
      if (conLineaBase) {
        await sql.query(
          `INSERT INTO usuario.linea_base
             (id_usuario, entidad_educativa, programa_academico, semestre_cursado,
              nivel_academico, ciudad, fecha_inicio_consumo, motivo_inicio_consumo,
              fecha_ultimo_consumo, frecuencia_consumo)
           VALUES ($1,'Institución de prueba','Programa de prueba',2,'PREGRADO',
                   'Neiva','2025-10-01','CURIOSIDAD','2026-10-01',1)`,
          [estudiante.id],
        );
      }
      const vigente = await documento();
      const agente = navegador();
      const sesion = await iniciar(agente, estudiante.correo);
      const datos = { idUsuario: estudiante.id, idConsentimeinto: vigente };
      await navegador().post(rutaConsentimiento).send(datos).expect(401);
      await agente.post(rutaConsentimiento).send(datos).expect(403);
      await agente
        .post(rutaConsentimiento)
        .set('X-CSRF-Token', sesion.csrfToken)
        .send({ ...datos, idConsentimeinto: anterior })
        .expect(400);
      await agente
        .post(rutaConsentimiento)
        .set('X-CSRF-Token', sesion.csrfToken)
        .send(datos)
        .expect(200);

      const estadoRegistro = conLineaBase
        ? 'REGISTRO_COMPLETO'
        : 'PENDIENTE_REVISION';
      const actual = await agente.get('/usuarios/sesion/actual').expect(200);
      expect(actual.body).toMatchObject({
        alcance: 'LIMITADA',
        estadoRegistro,
      });
      const guardado = await sql.query(
        `SELECT id_consentimiento, consentimiento_aceptado, registro_consumo_aceptado
         FROM usuario.usuarios WHERE id_usuario = $1`,
        [estudiante.id],
      );
      expect(guardado.rows).toEqual([
        {
          id_consentimiento: vigente,
          consentimiento_aceptado: true,
          registro_consumo_aceptado: true,
        },
      ]);
      const nueva = await iniciar(agente, estudiante.correo);
      expect(nueva).toMatchObject({
        alcance: conLineaBase ? 'COMPLETA' : 'LIMITADA',
        estadoRegistro,
      });
    },
  );
});
