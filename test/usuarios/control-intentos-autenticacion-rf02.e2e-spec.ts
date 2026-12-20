import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { hash } from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { UsuariosModule } from '../../src/modules/usuarios/usuarios.module';
import { CaptchaPort } from '../../src/modules/usuarios/application/ports/captcha.port';
import { ConfiguracionCaptcha } from '../../src/modules/usuarios/application/ports/configuracion-captcha';
import { EmailService } from '../../src/modules/usuarios/application/ports/email';
import { PasswordHasher } from '../../src/modules/usuarios/application/ports/password-hasher';
import { LimpiarIntentosAutenticacionCron } from '../../src/modules/usuarios/infrastructure/cron/limpiar-intentos-autenticacion.cron';
import { claveIntentosAutenticacion } from '../../src/modules/usuarios/infrastructure/security/clave-intentos-autenticacion';
import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';

const url = process.env.RF02_TEST_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;
const original = 'Segura123!';
const nueva = 'NuevaSegura456!';
const token = () => randomUUID();
const prefijoIp = `2001:db8:${randomUUID().slice(0, 4)}:${randomUUID().slice(0, 4)}::`;
const direccion = (sufijo: string) => prefijoIp + sufijo;
jest.setTimeout(90_000);

conPostgres('RF-02: control de autenticación HTTP con PostgreSQL real', () => {
  let app: NestExpressApplication;
  let owner: PrismaService;
  let db: PrismaService;
  let base: string;
  let passwordHash: string;
  const verificar = jest.fn<Promise<boolean>, [string, string, AbortSignal]>();
  const enviarCodigo = jest.fn<Promise<void>, [string, string]>();

  beforeAll(async () => {
    const destino = new URL(url!);
    if (
      destino.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf02_[a-z0-9_]+$/.test(destino.pathname)
    ) {
      throw new Error(
        'RF-02 requiere una base PostgreSQL local desechable brisa_rf02_*.',
      );
    }
    const anterior = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = destino.toString();
      owner = new PrismaService();
      destino.username = 'dev_backend';
      process.env.DATABASE_URL = destino.toString();
      db = new PrismaService();
      const modulo = await Test.createTestingModule({
        imports: [EventEmitterModule.forRoot({ global: true }), UsuariosModule],
      })
        .overrideProvider(PrismaService)
        .useValue(db)
        .overrideProvider(ConfiguracionCaptcha)
        .useValue({ activo: () => true })
        .overrideProvider(CaptchaPort)
        .useValue({ verificar })
        .overrideProvider(EmailService)
        .useValue({
          enviarRecuperacionContrasena: enviarCodigo,
          enviarRecuperacionNoDisponible: jest.fn(),
        })
        .compile();
      app = modulo.createNestApplication<NestExpressApplication>({
        logger: false,
      });
      app.set('trust proxy', 1);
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
      passwordHash = await hash(original, 4);
      const [rol] = await db.$queryRaw<
        { rol: string }[]
      >`SELECT current_user AS rol`;
      expect(rol.rol).toBe('dev_backend');
    } finally {
      if (anterior === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = anterior;
    }
  });

  beforeEach(() => {
    verificar.mockReset();
    verificar.mockResolvedValue(true);
    enviarCodigo.mockReset();
    enviarCodigo.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    await owner?.$disconnect();
  });

  async function cuenta() {
    const correo = randomUUID() + '@example.invalid';
    await owner.$executeRaw`
      INSERT INTO usuario.usuarios (correo_electronico, contrasena_hash, rol, estado_registro, estado_cuenta)
      VALUES (${correo}, ${passwordHash}, 'ADMINISTRATIVO', 'REGISTRO_COMPLETO', 'ACTIVA')`;
    return correo;
  }

  async function post(ruta: string, body: object, ip: string) {
    const respuesta = await fetch(base + ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify(body),
    });
    return {
      status: respuesta.status,
      body: (await respuesta.json()) as Record<string, unknown>,
      retryAfter: respuesta.headers.get('Retry-After'),
      cookie: respuesta.headers.get('Set-Cookie'),
    };
  }

  function login(
    correo: string,
    ip: string,
    contrasena = 'incorrecta',
    captchaToken?: string,
  ) {
    return post(
      '/usuarios/iniciar-sesion',
      { correoElectronico: correo, contrasena, captchaToken },
      ip,
    );
  }

  async function contador(tipo: 'CORREO' | 'IP', valor: string) {
    const clave = claveIntentosAutenticacion(tipo, valor);
    const [fila] = await owner.$queryRaw<
      {
        clave_hash: string;
        fallos: number;
        inicio_ventana: Date;
        pausa_hasta: Date | null;
      }[]
    >`
      SELECT clave_hash, fallos, inicio_ventana, pausa_hasta FROM usuario.intentos_autenticacion WHERE clave_hash=${clave}`;
    return fila ?? null;
  }

  async function pausar(correo: string, ip: string) {
    for (let i = 1; i <= 8; i++) {
      const respuesta = await login(correo, ip, 'incorrecta', token());
      expect(respuesta.status).toBe(i === 8 ? 429 : 401);
    }
  }

  it('exige captcha tras tres fallos, valida primero y devuelve mensajes genéricos', async () => {
    const correo = await cuenta();
    const ip = direccion('11');
    for (let i = 1; i <= 3; i++) {
      const respuesta = await login(correo, ip);
      expect(respuesta.status).toBe(401);
      expect(respuesta.body).toMatchObject({
        captcha_requerido: i === 3,
        message:
          'Credenciales inválidas. Verifique su correo electrónico y contraseña.',
      });
    }
    const compare = jest.spyOn(app.get(PasswordHasher), 'compare');
    try {
      expect((await login(correo, ip, original)).body).toMatchObject({
        codigo: 'CAPTCHA_REQUERIDO',
      });
      verificar.mockResolvedValueOnce(false);
      const invalido = await login(correo, ip, original, token());
      expect(invalido).toMatchObject({
        status: 422,
        body: { codigo: 'CAPTCHA_INVALIDO' },
      });
      expect(compare).not.toHaveBeenCalled();
      expect((await contador('CORREO', correo))?.fallos).toBe(3);
      verificar.mockRejectedValueOnce(
        new Error('proveedor externo no disponible'),
      );
      expect(await login(correo, ip, original, token())).toMatchObject({
        status: 503,
        body: { codigo: 'CAPTCHA_NO_DISPONIBLE' },
      });
      expect(compare).not.toHaveBeenCalled();
      const exito = await login(correo, ip, original, token());
      expect(exito.status).toBe(200);
      expect(exito.cookie).toContain('HttpOnly');
      expect(await contador('CORREO', correo)).toBeNull();
      expect((await contador('IP', ip))?.fallos).toBe(3);
    } finally {
      compare.mockRestore();
    }
  });

  it('la IP exige captcha a partir de diez fallos de correos distintos y no se pausa', async () => {
    const ip = direccion('12');
    for (let i = 1; i <= 10; i++) {
      const respuesta = await login(await cuenta(), ip);
      expect(respuesta.status).toBe(401);
      expect(respuesta.body.captcha_requerido).toBe(i === 10);
    }
    const correo = await cuenta();
    expect((await login(correo, ip, original)).status).toBe(422);
    expect((await login(correo, ip, original, token())).status).toBe(200);
    expect(await contador('CORREO', correo)).toBeNull();
    expect(await contador('IP', ip)).toMatchObject({
      fallos: 10,
      pausa_hasta: null,
    });
  });

  it('serializa correos diferentes que comparten IP y exige captcha sin sobrepasar el umbral', async () => {
    const ip = direccion('18');
    const correos: string[] = [];
    // La carga simultánea pertenece al login; no se saturan las conexiones con la siembra.
    for (let i = 0; i < 12; i++) correos.push(await cuenta());
    const respuestas = await Promise.all(
      correos.map((correo) => login(correo, ip)),
    );
    expect(respuestas.map((r) => r.status).sort()).toEqual([
      ...Array<number>(10).fill(401),
      422,
      422,
    ]);
    expect(
      respuestas.filter(
        (r) => r.status === 422 && r.body.codigo === 'CAPTCHA_REQUERIDO',
      ),
    ).toHaveLength(2);
    expect(
      respuestas.filter(
        (r) => r.status === 401 && r.body.captcha_requerido === true,
      ),
    ).toHaveLength(1);
    expect(await contador('IP', ip)).toMatchObject({
      fallos: 10,
      pausa_hasta: null,
    });
  });

  it('ocho fallos pausan el correo sin prolongar la pausa ni alterar una sesión activa', async () => {
    const correo = await cuenta();
    const ip = direccion('13');
    expect((await login(correo, ip, original)).status).toBe(200);
    await pausar(correo, ip);
    const antes = await contador('CORREO', correo);
    expect(antes?.fallos).toBe(8);
    const [sesion] = await owner.$queryRaw<
      { estado: string; activa: boolean }[]
    >`
      SELECT u.estado_cuenta::text AS estado, s.activa FROM usuario.usuarios u JOIN usuario.sesiones s ON s.id_usuario=u.id_usuario WHERE u.correo_electronico=${correo}`;
    expect(sesion).toEqual({ estado: 'ACTIVA', activa: true });
    const compare = jest.spyOn(app.get(PasswordHasher), 'compare');
    try {
      const pausa = await login(correo, direccion('14'), original, token());
      expect(pausa.status).toBe(429);
      expect(pausa.body.codigo).toBe('DEMASIADOS_INTENTOS');
      expect(Number(pausa.retryAfter)).toBe(pausa.body.reintentar_en_segundos);
      expect(Number(pausa.retryAfter)).toBeGreaterThan(0);
      expect(Number(pausa.retryAfter)).toBeLessThanOrEqual(900);
      expect(compare).not.toHaveBeenCalled();
      expect(await contador('CORREO', correo)).toEqual(antes);
      expect(await contador('IP', direccion('14'))).toBeNull();
      await owner.$executeRaw`UPDATE usuario.intentos_autenticacion SET inicio_ventana=clock_timestamp()-interval '16 minutes', pausa_hasta=clock_timestamp()-interval '1 second' WHERE clave_hash=${claveIntentosAutenticacion('CORREO', correo)}`;
      expect((await login(correo, direccion('14'), original)).status).toBe(200);
      expect(await contador('CORREO', correo)).toBeNull();
    } finally {
      compare.mockRestore();
    }
  });

  it('serializa intentos simultáneos con correo inexistente y no pierde incrementos', async () => {
    const correo = randomUUID() + '@example.invalid';
    const ip = direccion('15');
    const compare = jest.spyOn(app.get(PasswordHasher), 'compare');
    try {
      const respuestas = await Promise.all(
        Array.from({ length: 10 }, () =>
          login(correo, ip, 'incorrecta', token()),
        ),
      );
      expect(respuestas.map((r) => r.status).sort()).toEqual([
        ...Array<number>(7).fill(401),
        429,
        429,
        429,
      ]);
      expect(
        respuestas.filter(
          (r) => r.status === 401 && r.body.captcha_requerido === true,
        ),
      ).toHaveLength(5);
      expect(compare).toHaveBeenCalledTimes(8);
      expect(verificar).toHaveBeenCalledTimes(5);
      expect(await contador('CORREO', correo)).toMatchObject({ fallos: 8 });
      expect(await contador('IP', ip)).toMatchObject({ fallos: 8 });
      expect((await contador('CORREO', correo))?.clave_hash).toMatch(
        /^[a-f0-9]{64}$/,
      );
    } finally {
      compare.mockRestore();
    }
  });

  it('restablecer la contraseña levanta la pausa del correo dentro del mismo commit', async () => {
    const correo = await cuenta();
    const ip = direccion('16');
    await pausar(correo, ip);
    verificar.mockResolvedValue(true);
    expect(
      (
        await post(
          '/usuarios/envio-codigo-recuperacion',
          { correoElectronico: correo, captchaToken: 'valido' },
          ip,
        )
      ).status,
    ).toBe(202);
    const codigo = enviarCodigo.mock.calls[0][1];
    const incorrecto = codigo === '000000' ? '000001' : '000000';
    expect(
      (
        await post(
          '/usuarios/actualizar-contrasena',
          {
            correoElectronico: correo,
            codigo: incorrecto,
            nuevaContrasena: nueva,
          },
          ip,
        )
      ).status,
    ).toBe(400);
    expect((await contador('CORREO', correo))?.fallos).toBe(8);
    const respuesta = await post(
      '/usuarios/actualizar-contrasena',
      { correoElectronico: correo, codigo, nuevaContrasena: nueva },
      ip,
    );
    expect(respuesta.status).toBe(200);
    expect(await contador('CORREO', correo)).toBeNull();
    expect((await contador('IP', ip))?.fallos).toBe(8);
    expect((await login(correo, ip, nueva)).status).toBe(200);
  });

  it('el cron limpia ventanas y pausas vencidas, conserva las activas y no usa datos en claro', async () => {
    const correoVencido = randomUUID() + '@example.invalid';
    const correoPausado = randomUUID() + '@example.invalid';
    const ipVencida = direccion('17');
    const claveVencida = claveIntentosAutenticacion('CORREO', correoVencido);
    const clavePausada = claveIntentosAutenticacion('CORREO', correoPausado);
    const claveIp = claveIntentosAutenticacion('IP', ipVencida);
    await owner.$executeRaw`
      INSERT INTO usuario.intentos_autenticacion (clave_hash,tipo,fallos,inicio_ventana,pausa_hasta) VALUES
      (${claveVencida},'CORREO',8,clock_timestamp()-interval '16 minutes',clock_timestamp()-interval '1 second'),
      (${clavePausada},'CORREO',8,clock_timestamp()-interval '16 minutes',clock_timestamp()+interval '5 minutes'),
      (${claveIp},'IP',10,clock_timestamp()-interval '16 minutes',NULL)`;
    await app.get(LimpiarIntentosAutenticacionCron).ejecutar();
    expect(await contador('CORREO', correoVencido)).toBeNull();
    expect(await contador('IP', ipVencida)).toBeNull();
    expect((await contador('CORREO', correoPausado))?.fallos).toBe(8);
  });
});
