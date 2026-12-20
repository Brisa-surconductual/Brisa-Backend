import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { randomUUID, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { compare } from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { UsuariosModule } from '../../src/modules/usuarios/usuarios.module';
import { EmailService } from '../../src/modules/usuarios/application/ports/email';
import { RecoveryTokenGenerator } from '../../src/modules/usuarios/application/ports/passhwor-recovery-token-generator';
import { RecuperacionRepository } from '../../src/modules/usuarios/domain/repositories/recuperacion.repository';
import { EstadoCuenta } from '../../src/modules/usuarios/domain/enums/estado-cuenta';
import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';

// UsuariosModule importa M07 por el contrato RF-06; esta suite no usa Web Push.
jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

const url = process.env.RF07_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
jest.setTimeout(30_000);

conPostgres('RF-07: HTTP, wiring y persistencia con PostgreSQL real', () => {
  let app: INestApplication;
  let owner: PrismaService;
  let db: PrismaService;
  let base: string;
  let repo: RecuperacionRepository;
  const generar = jest.fn(() =>
    String(randomInt(0, 1_000_000)).padStart(6, '0'),
  );
  const correoCodigo = jest
    .fn<Promise<void>, [string, string]>()
    .mockResolvedValue(undefined);
  const correoRazon = jest
    .fn<Promise<void>, [string, EstadoCuenta]>()
    .mockResolvedValue(undefined);
  const cuentas: string[] = [];

  beforeAll(async () => {
    const destino = new URL(url!);
    if (
      destino.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf07_[a-z0-9_]+$/u.test(destino.pathname)
    ) {
      throw new Error(
        'RF-07 requiere una base PostgreSQL local desechable brisa_rf07_*.',
      );
    }
    const anterior = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = destino.toString();
      owner = new PrismaService();
      destino.username = 'brisa_app';
      process.env.DATABASE_URL = destino.toString();
      db = new PrismaService();
      const modulo = await Test.createTestingModule({
        imports: [EventEmitterModule.forRoot({ global: true }), UsuariosModule],
      })
        .overrideProvider(PrismaService)
        .useValue(db)
        .overrideProvider(EmailService)
        .useValue({
          enviarRecuperacionContrasena: correoCodigo,
          enviarRecuperacionNoDisponible: correoRazon,
        })
        .overrideProvider(RecoveryTokenGenerator)
        .useValue({ generarToken: generar })
        .compile();
      app = modulo.createNestApplication();
      app.useGlobalPipes(
        new ValidationPipe({
          transform: true,
          whitelist: true,
          forbidNonWhitelisted: true,
        }),
      );
      instalarFiltroGlobalDeBrisa(app);
      await app.listen(0, '127.0.0.1');
      base = await app.getUrl();
      repo = app.get(RecuperacionRepository);
    } finally {
      if (anterior === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = anterior;
    }
  }, 45_000);

  beforeEach(() => {
    jest.clearAllMocks();
    correoCodigo.mockResolvedValue(undefined);
    correoRazon.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    try {
      await app?.close();
      if (owner && cuentas.length) {
        await owner.$executeRaw`DELETE FROM usuario.solicitudes_recuperacion WHERE correo_electronico = ANY(${cuentas}::text[])`;
        await owner.$executeRaw`DELETE FROM usuario.usuarios WHERE correo_electronico = ANY(${cuentas}::text[])`;
      }
    } finally {
      await db?.$disconnect();
      await owner?.$disconnect();
    }
  }, 60_000);

  function nuevoCorreo() {
    const correo = randomUUID() + '@example.invalid';
    cuentas.push(correo);
    return correo;
  }

  async function cuenta(estado = EstadoCuenta.ACTIVA) {
    const correo = nuevoCorreo();
    await owner.$executeRaw`
      INSERT INTO usuario.usuarios (correo_electronico, contrasena_hash, rol, estado_registro, estado_cuenta)
      VALUES (${correo}, 'hash-de-prueba', 'ADMINISTRATIVO', 'REGISTRO_COMPLETO', ${estado}::usuario.estado_cuenta_enum)`;
    return correo;
  }

  async function solicitar(
    correo: unknown,
    extra = {},
    headers: Record<string, string> = {},
  ) {
    const response = await fetch(base + '/usuarios/envio-codigo-recuperacion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ correoElectronico: correo, ...extra }),
    });
    return {
      status: response.status,
      cache: response.headers.get('cache-control'),
      body: (await response.json()) as unknown,
    };
  }

  async function filas(correo: string) {
    return owner.$queryRaw<
      {
        codigo_hash: string | null;
        estado_codigo: string | null;
        direccion_ip: string;
        fecha_expiracion: Date | null;
        fecha_solicitud: Date;
        intentos_fallidos: number;
      }[]
    >`
      SELECT codigo_hash, estado_codigo::text, direccion_ip, fecha_expiracion, fecha_solicitud, intentos_fallidos
      FROM usuario.solicitudes_recuperacion WHERE correo_electronico = ${correo}
      ORDER BY fecha_solicitud, id_solicitud`;
  }

  async function restablecer(
    correo: unknown,
    codigo: unknown,
    nuevaContrasena = 'Segura123!',
  ) {
    const response = await fetch(base + '/usuarios/actualizar-contrasena', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        correoElectronico: correo,
        codigo,
        nuevaContrasena,
      }),
    });
    return {
      status: response.status,
      body: (await response.json()) as unknown,
    };
  }

  async function emitir(correo: string) {
    expect((await solicitar(correo)).status).toBe(202);
    return correoCodigo.mock.calls.at(-1)![1];
  }

  async function hashDeCuenta(correo: string) {
    const [usuario] = await owner.$queryRaw<{ contrasena_hash: string }[]>`
      SELECT contrasena_hash FROM usuario.usuarios WHERE correo_electronico = ${correo}`;
    return usuario.contrasena_hash;
  }

  function codigoIncorrecto(codigo: string) {
    return codigo === '000000' ? '000001' : '000000';
  }

  async function sembrarIntentos(
    correo: string,
    cantidad: number,
    horas: number,
    ip = '192.0.2.10',
  ) {
    await owner.$executeRaw`
      INSERT INTO usuario.solicitudes_recuperacion (correo_electronico, direccion_ip, fecha_solicitud, estado_codigo)
      SELECT ${correo}, ${ip}, clock_timestamp() - ${horas}::double precision * interval '1 hour', NULL
      FROM generate_series(1, ${cantidad}::int)`;
  }

  it('responde 202 idéntico para cuenta activa y correo inexistente, sin cachear', async () => {
    const activa = await cuenta();
    const inexistente = nuevoCorreo();
    const real = await solicitar(' ' + activa.toUpperCase() + ' ');
    const desconocida = await solicitar(inexistente);
    expect(real).toEqual(desconocida);
    expect(real).toEqual({
      status: 202,
      cache: 'no-store',
      body: { mensaje: 'Recibirás un código de recuperación al correo' },
    });
    expect(correoCodigo).toHaveBeenCalledTimes(1);
    expect(correoRazon).not.toHaveBeenCalled();
    expect(await filas(inexistente)).toEqual([
      expect.objectContaining({ codigo_hash: null, estado_codigo: null }),
    ]);
    const [fila] = await filas(activa);
    expect(fila.codigo_hash).not.toBe(correoCodigo.mock.calls[0][1]);
    expect(fila.direccion_ip).toBe('127.0.0.1');
    expect(
      fila.fecha_expiracion!.getTime() - fila.fecha_solicitud.getTime(),
    ).toBe(900_000);
  });

  it.each([EstadoCuenta.BLOQUEADA, EstadoCuenta.INACTIVA] as const)(
    'no crea código y envía por correo la razón %s',
    async (estado) => {
      const correo = await cuenta(estado);
      expect(await solicitar(correo)).toEqual({
        status: 202,
        cache: 'no-store',
        body: { mensaje: 'Recibirás un código de recuperación al correo' },
      });
      expect(correoRazon).toHaveBeenCalledWith(correo, estado);
      expect(generar).not.toHaveBeenCalled();
      expect(correoCodigo).not.toHaveBeenCalled();
      expect(await filas(correo)).toEqual([
        expect.objectContaining({ codigo_hash: null, estado_codigo: null }),
      ]);
    },
  );

  it('no genera códigos para cuentas pendientes de activación', async () => {
    const correo = await cuenta(EstadoCuenta.PENDIENTE_ACTIVACION);
    expect((await solicitar(correo)).status).toBe(202);
    expect(generar).not.toHaveBeenCalled();
    expect(correoCodigo).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'cuenta tres solicitudes y rechaza la cuarta (cuenta existente: %s)',
    async (existe) => {
      const correo = existe ? await cuenta() : nuevoCorreo();
      for (let i = 0; i < 3; i++)
        expect((await solicitar(correo)).status).toBe(202);
      const cuarta = await solicitar(correo.toUpperCase());
      expect(cuarta.status).toBe(429);
      expect(cuarta.body).not.toHaveProperty('correo');
      expect(await filas(correo)).toHaveLength(3);
      expect(correoCodigo).toHaveBeenCalledTimes(existe ? 3 : 0);
    },
  );

  it('aplica 15 solicitudes en 24 horas por correo aunque sean de otra IP', async () => {
    const correo = nuevoCorreo();
    await sembrarIntentos(correo, 14, 2);
    expect((await solicitar(correo)).status).toBe(202);
    expect((await solicitar(correo)).status).toBe(429);
    expect(await filas(correo)).toHaveLength(15);
  });

  it('no limita toda una IP pública cuando el correo es diferente', async () => {
    const primero = nuevoCorreo();
    for (let i = 0; i < 3; i++) await solicitar(primero);
    expect((await solicitar(nuevoCorreo())).status).toBe(202);
  });

  it('no permite cambiar la IP declarando una cabecera de proxy no confiable', async () => {
    const correo = nuevoCorreo();
    for (let i = 0; i < 3; i++) await solicitar(correo);
    expect(
      (await solicitar(correo, {}, { 'X-Forwarded-For': '203.0.113.8' }))
        .status,
    ).toBe(429);
    expect(await filas(correo)).toHaveLength(3);
  });

  it('aplica la cuota diaria también bajo concurrencia', async () => {
    const correo = nuevoCorreo();
    await sembrarIntentos(correo, 14, 2);
    const respuestas = await Promise.all(
      Array.from({ length: 6 }, () => solicitar(correo)),
    );
    expect(respuestas.filter((r) => r.status === 202)).toHaveLength(1);
    expect(respuestas.filter((r) => r.status === 429)).toHaveLength(5);
    expect(await filas(correo)).toHaveLength(15);
  });

  it('no emite más correos para una cuenta bloqueada al superar el límite', async () => {
    const correo = await cuenta(EstadoCuenta.BLOQUEADA);
    for (let i = 0; i < 3; i++)
      expect((await solicitar(correo)).status).toBe(202);
    expect((await solicitar(correo)).status).toBe(429);
    expect(correoRazon).toHaveBeenCalledTimes(3);
    expect(generar).not.toHaveBeenCalled();
  });

  it('invalida un código emitido previamente si la cuenta pasó a inactiva', async () => {
    const correo = await cuenta();
    await solicitar(correo);
    const codigo = correoCodigo.mock.calls[0][1];
    await owner.$executeRaw`UPDATE usuario.usuarios SET estado_cuenta = 'INACTIVA' WHERE correo_electronico = ${correo}`;
    expect((await solicitar(correo)).status).toBe(202);
    expect((await restablecer(correo, codigo)).status).toBe(400);
    expect(correoRazon).toHaveBeenCalledWith(correo, EstadoCuenta.INACTIVA);
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it('libera cuota horaria y diaria al vencer la ventana', async () => {
    const correo = nuevoCorreo();
    await sembrarIntentos(correo, 15, 24.001, '127.0.0.1');
    await sembrarIntentos(correo, 3, 1.001, '127.0.0.1');
    expect((await solicitar(correo)).status).toBe(202);
  });

  it('un código nuevo invalida el anterior para el consumidor de restablecimiento', async () => {
    const correo = await cuenta();
    await solicitar(correo);
    const primero = correoCodigo.mock.calls[0][1];
    await solicitar(correo);
    const segundo = correoCodigo.mock.calls[1][1];
    expect((await restablecer(correo, primero)).status).toBe(400);
    expect((await restablecer(correo, segundo)).status).toBe(200);
    expect((await filas(correo)).map((f) => f.estado_codigo)).toEqual([
      'EXPIRADO',
      'USADO',
    ]);
  });

  it('serializa solicitudes simultáneas: admite solo tres y conserva un único código activo', async () => {
    const correo = await cuenta();
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, () => solicitar(correo)),
    );
    expect(respuestas.filter((r) => r.status === 202)).toHaveLength(3);
    expect(respuestas.filter((r) => r.status === 429)).toHaveLength(5);
    const registros = await filas(correo);
    expect(registros).toHaveLength(3);
    expect(registros.filter((r) => r.estado_codigo === 'ACTIVO')).toHaveLength(
      1,
    );
  });

  it('revierte la invalidación si falla la escritura del código nuevo', async () => {
    const correo = await cuenta();
    await solicitar(correo);
    await expect(
      repo.ejecutarSolicitud(correo, async (tx) => {
        await tx.invalidarCodigos();
        throw new Error('fallo simulado de persistencia');
      }),
    ).rejects.toMatchObject({
      codigo: 'RECUPERACION_NO_DISPONIBLE',
      cause: expect.any(Error) as unknown,
    });
    expect((await filas(correo))[0].estado_codigo).toBe('ACTIVO');
    expect(await filas(correo)).toHaveLength(1);
  });

  it('no deja la invalidación confirmada al agotarse las colisiones', async () => {
    const correo = await cuenta();
    await solicitar(correo);
    const primero = correoCodigo.mock.calls[0][1];
    generar
      .mockReturnValueOnce(primero)
      .mockReturnValueOnce(primero)
      .mockReturnValueOnce(primero)
      .mockReturnValueOnce(primero)
      .mockReturnValueOnce(primero);
    expect((await solicitar(correo)).status).toBe(503);
    expect((await filas(correo))[0].estado_codigo).toBe('ACTIVO');
    expect(await filas(correo)).toHaveLength(1);
  });

  it('restablece solo la cuenta del correo normalizado, con hash y uso único', async () => {
    const correo = await cuenta();
    const codigo = await emitir(correo);
    const respuesta = await restablecer(
      ' ' + correo.toUpperCase() + ' ',
      codigo,
    );
    expect(respuesta).toEqual({
      status: 200,
      body: { mensaje: 'Contraseña actualizada correctamente.' },
    });
    expect(await compare('Segura123!', await hashDeCuenta(correo))).toBe(true);
    expect((await filas(correo))[0]).toMatchObject({
      estado_codigo: 'USADO',
      intentos_fallidos: 0,
    });
    expect((await restablecer(correo, codigo, 'Otra1234!')).status).toBe(400);
    expect(await compare('Segura123!', await hashDeCuenta(correo))).toBe(true);
  });

  it('rechaza código ajeno y solo contabiliza el intento de la cuenta indicada', async () => {
    const titular = await cuenta();
    const otra = await cuenta();
    const codigoTitular = await emitir(titular);
    const codigoOtra = await emitir(otra);
    const ajeno = await restablecer(otra, codigoTitular);
    const desconocido = await restablecer(nuevoCorreo(), codigoTitular);
    expect(ajeno).toEqual(desconocido);
    expect(ajeno.status).toBe(400);
    expect(JSON.stringify(ajeno.body)).toContain(
      'El código de recuperación no es válido',
    );
    expect((await filas(titular))[0].intentos_fallidos).toBe(0);
    expect((await filas(otra))[0].intentos_fallidos).toBe(1);
    expect(await hashDeCuenta(titular)).toBe('hash-de-prueba');
    expect(await hashDeCuenta(otra)).toBe('hash-de-prueba');
    expect((await restablecer(otra, codigoOtra)).status).toBe(200);
    expect((await restablecer(titular, codigoTitular)).status).toBe(200);
  });

  it('persiste los cuatro fallos y todavía acepta el código correcto', async () => {
    const correo = await cuenta();
    const codigo = await emitir(correo);
    for (let intento = 1; intento <= 4; intento++) {
      expect((await restablecer(correo, codigoIncorrecto(codigo))).status).toBe(
        400,
      );
      expect((await filas(correo))[0]).toMatchObject({
        estado_codigo: 'ACTIVO',
        intentos_fallidos: intento,
      });
    }
    expect((await restablecer(correo, codigo)).status).toBe(200);
    expect((await filas(correo))[0]).toMatchObject({
      estado_codigo: 'USADO',
      intentos_fallidos: 4,
    });
  });

  it('al quinto fallo concurrente expira el código y no permite superar el límite', async () => {
    const correo = await cuenta();
    const codigo = await emitir(correo);
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, () =>
        restablecer(correo, codigoIncorrecto(codigo)),
      ),
    );
    expect(respuestas.every((respuesta) => respuesta.status === 400)).toBe(
      true,
    );
    expect((await filas(correo))[0]).toMatchObject({
      estado_codigo: 'EXPIRADO',
      intentos_fallidos: 5,
    });
    expect(await restablecer(correo, codigo)).toEqual(respuestas[0]);
    expect(await hashDeCuenta(correo)).toBe('hash-de-prueba');
    const nuevo = await emitir(correo);
    expect((await filas(correo))[1]).toMatchObject({
      estado_codigo: 'ACTIVO',
      intentos_fallidos: 0,
    });
    expect((await restablecer(correo, nuevo)).status).toBe(200);
  });

  it('permite un solo restablecimiento simultáneo con el código correcto', async () => {
    const correo = await cuenta();
    const codigo = await emitir(correo);
    const respuestas = await Promise.all(
      Array.from({ length: 4 }, () => restablecer(correo, codigo)),
    );
    expect(respuestas.map(({ status }) => status).sort()).toEqual([
      200, 400, 400, 400,
    ]);
    expect((await filas(correo))[0]).toMatchObject({
      estado_codigo: 'USADO',
      intentos_fallidos: 0,
    });
  });

  it('serializa el restablecimiento concurrente con la emisión de otro código', async () => {
    const correo = await cuenta();
    const codigo = await emitir(correo);
    const [solicitud, respuesta] = await Promise.all([
      solicitar(correo),
      restablecer(correo, codigo),
    ]);
    expect(solicitud.status).toBe(202);
    expect([200, 400]).toContain(respuesta.status);
    const registros = await filas(correo);
    expect(registros[0].estado_codigo).toBe(
      respuesta.status === 200 ? 'USADO' : 'EXPIRADO',
    );
    expect(registros[1].estado_codigo).toBe('ACTIVO');
    expect(
      (await restablecer(correo, correoCodigo.mock.calls.at(-1)![1])).status,
    ).toBe(200);
  });

  it.each([
    EstadoCuenta.BLOQUEADA,
    EstadoCuenta.INACTIVA,
    EstadoCuenta.PENDIENTE_ACTIVACION,
  ])(
    'rechaza con mensaje genérico si la cuenta cambió a %s después de emitir el código',
    async (estado) => {
      const correo = await cuenta();
      const codigo = await emitir(correo);
      await owner.$executeRaw`
        UPDATE usuario.usuarios SET estado_cuenta = ${estado}::usuario.estado_cuenta_enum WHERE correo_electronico = ${correo}`;
      const respuesta = await restablecer(correo, codigo);
      expect(respuesta).toEqual(await restablecer(nuevoCorreo(), codigo));
      expect(respuesta.status).toBe(400);
      expect(await hashDeCuenta(correo)).toBe('hash-de-prueba');
      expect((await filas(correo))[0].intentos_fallidos).toBe(0);
    },
  );

  it('rechaza código vencido por tiempo, correo ausente y contraseña débil', async () => {
    const correo = await cuenta();
    const codigo = await emitir(correo);
    for (const invalido of [undefined, null, '', 'sin-correo', 99]) {
      expect((await restablecer(invalido, codigo)).status).toBe(400);
    }
    expect((await restablecer(correo, codigo, 'debil')).status).toBe(400);
    await owner.$executeRaw`
      UPDATE usuario.solicitudes_recuperacion SET fecha_expiracion = clock_timestamp() - interval '1 second'
      WHERE correo_electronico = ${correo}`;
    expect(await restablecer(correo, codigo)).toEqual(
      await restablecer(nuevoCorreo(), codigo),
    );
    expect(await hashDeCuenta(correo)).toBe('hash-de-prueba');
    expect((await filas(correo))[0].intentos_fallidos).toBe(0);
  });

  it('revierte contraseña y consumo del código cuando falla la transacción', async () => {
    const correo = await cuenta();
    const codigo = await emitir(correo);
    await expect(
      repo.ejecutarRestablecimiento(correo, async (tx) => {
        await tx.guardarRestablecimiento(
          tx.solicitud!,
          'hash-que-debe-revertirse',
        );
        throw new Error('fallo simulado');
      }),
    ).rejects.toMatchObject({ codigo: 'RESTABLECIMIENTO_NO_DISPONIBLE' });
    expect(await hashDeCuenta(correo)).toBe('hash-de-prueba');
    expect((await filas(correo))[0].estado_codigo).toBe('ACTIVO');
    expect((await restablecer(correo, codigo)).status).toBe(200);
  });

  it('rechaza entradas inválidas y campos extra sin persistir ni enviar', async () => {
    for (const valor of [undefined, null, 123, '', 'no-es-correo']) {
      expect((await solicitar(valor)).status).toBe(400);
    }
    const correo = nuevoCorreo();
    expect((await solicitar(correo, { estadoCuenta: 'ACTIVA' })).status).toBe(
      400,
    );
    expect(await filas(correo)).toHaveLength(0);
    expect(correoCodigo).not.toHaveBeenCalled();
  });

  it('migra códigos históricos duplicados conservando el más reciente y todo el historial', async () => {
    const correo = await cuenta();
    const sql = await readFile(
      resolve(
        __dirname,
        '../../prisma/migrations/20261218000100_usuario_solicitud_recuperacion_segura_rf07/migration.sql',
      ),
      'utf8',
    );
    const cliente = new Client({ connectionString: url });
    await cliente.connect();
    try {
      // Recrea solo en esta base desechable la situación anterior a los índices.
      await cliente.query(
        'DROP INDEX usuario.uq_recuperacion_codigo_activo_correo; DROP INDEX usuario.ix_recuperacion_correo_fecha',
      );
      await cliente.query(
        `
        INSERT INTO usuario.solicitudes_recuperacion
          (correo_electronico, direccion_ip, codigo_hash, fecha_solicitud, fecha_expiracion, estado_codigo)
        VALUES ($1, '192.0.2.9', $2, now() - interval '2 minutes', now() + interval '13 minutes', 'ACTIVO'),
               (upper($1), '192.0.2.9', $3, now() - interval '1 minute', now() + interval '14 minutes', 'ACTIVO'),
               ($1, '192.0.2.9', $4, now() - interval '20 minutes', now() - interval '5 minutes', 'ACTIVO')`,
        [correo, randomUUID(), randomUUID(), randomUUID()],
      );
      await cliente.query(sql);
      const historico = await cliente.query<{
        estado_codigo: string;
        correo_electronico: string;
      }>(
        'SELECT estado_codigo, correo_electronico FROM usuario.solicitudes_recuperacion WHERE lower(correo_electronico) = $1 ORDER BY fecha_solicitud',
        [correo],
      );
      expect(historico.rows.map((f) => f.estado_codigo)).toEqual([
        'EXPIRADO',
        'EXPIRADO',
        'ACTIVO',
      ]);
      expect(historico.rows[2].correo_electronico).toBe(correo.toUpperCase());
      await expect(
        cliente.query(
          `INSERT INTO usuario.solicitudes_recuperacion
        (correo_electronico, direccion_ip, codigo_hash, fecha_expiracion, estado_codigo)
        VALUES ($1, '192.0.2.9', $2, now() + interval '15 minutes', 'ACTIVO')`,
          [correo, randomUUID()],
        ),
      ).rejects.toMatchObject({ code: '23505' });
      await cliente.query(
        'DELETE FROM usuario.solicitudes_recuperacion WHERE lower(correo_electronico) = $1',
        [correo],
      );
    } finally {
      await cliente.end();
    }
  });
});
