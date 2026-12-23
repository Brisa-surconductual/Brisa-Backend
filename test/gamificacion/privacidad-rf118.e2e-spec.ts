import {
  Controller,
  Get,
  type INestApplication,
  Logger,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { RegistrarAccesoAjenoService } from '../../src/modules/gamificacion/application/services/registrar-acceso-ajeno.service';
import { GamificacionModule } from '../../src/modules/gamificacion/gamificacion.module';
import { PrismaDelEstudianteRepository } from '../../src/modules/gamificacion/infrastructure/persistence/prisma-del-estudiante.repository';
import { AccesoNarrativoEstudiante } from '../../src/modules/gamificacion/presentation/decorators/acceso-narrativo-estudiante.decorator';
import { SessionConfig } from '../../src/modules/usuarios/application/ports/session-config';
import { SessionCookieConfig } from '../../src/modules/usuarios/application/ports/session-cookie-config';
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';
import { AlcanceSesion } from '../../src/modules/usuarios/domain/enums/alcance-sesion.enum';
import { EstadoCuenta } from '../../src/modules/usuarios/domain/enums/estado-cuenta';
import { MotivoCierre } from '../../src/modules/usuarios/domain/enums/motivo-cierre-enum';
import { Rol } from '../../src/modules/usuarios/domain/enums/rol.enum';
import { SesionRepository } from '../../src/modules/usuarios/domain/repositories/sesion.repository';
import { UsuarioRepository } from '../../src/modules/usuarios/domain/repositories/user.repository';
import type { AuthenticatedSessionRequest } from '../../src/modules/usuarios/presentation/http/authenticated-session-request';
import { AuditoriaAdministrativaPort } from '../../src/shared/application/ports/auditoria-administrativa.port';
import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';

const ANA = '1a7da199-454a-4626-8dff-0a29d0db76c8';
const BETO = '141c7c48-2eeb-4710-97e0-699479a2fd96';
const PERSONAL = '9f0c2a11-7b3d-4c1a-a111-3c5d7e9f1b2d';
const DE_ANA = 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e51';
const DE_BETO = 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e52';

const sesiones: Record<string, { id: string; idUsuario: string }> = {
  ana: { id: DE_ANA, idUsuario: ANA },
  beto: { id: DE_BETO, idUsuario: BETO },
  vencida: { id: DE_ANA, idUsuario: ANA },
  admin: { id: DE_ANA, idUsuario: PERSONAL },
};

let gamificacionCaida = false;
const recursos = [
  { id: DE_ANA, id_usuario: ANA },
  { id: DE_BETO, id_usuario: BETO },
];

/** Repositorio de prueba: M-06 aún no tiene rutas propias (llegan con sus HU). */
class RecursosDePrueba extends PrismaDelEstudianteRepository {
  buscar(idUsuario: string, id: string) {
    return this.delEstudiante(idUsuario, (filtro) => {
      if (gamificacionCaida) return Promise.reject(new Error('BD caída'));
      return Promise.resolve(
        recursos.find(
          (r) => r.id === id && r.id_usuario === filtro.id_usuario,
        ) ?? null,
      );
    });
  }
}

@Controller('m06-prueba')
@AccesoNarrativoEstudiante()
class PruebaController {
  private readonly recursos = new RecursosDePrueba();

  constructor(private readonly accesoAjeno: RegistrarAccesoAjenoService) {}

  @Get(':id')
  async leer(
    @Param('id') id: string,
    @Req() peticion: AuthenticatedSessionRequest,
  ) {
    const { usuario, sesion } = peticion.autenticacion;
    return (
      (await this.recursos.buscar(usuario.id_usuario, id)) ??
      this.accesoAjeno.denegar(
        {
          idUsuario: usuario.id_usuario,
          idSesionAutenticacion: sesion.id_sesion,
          direccionIp: peticion.ip ?? 'desconocida',
        },
        id,
        peticion.path,
      )
    );
  }

  @Post()
  escribir() {
    return { recibido: true };
  }
}

jest.setTimeout(30_000);

// M-06 aún no tiene rutas: se cuelga la de prueba del módulo real para que los
// guards se resuelvan con sus dependencias verdaderas (SDD 2.3.3).
Reflect.defineMetadata(
  MODULE_METADATA.CONTROLLERS,
  [PruebaController],
  GamificacionModule,
);

describe('Privacidad de la historia (RF-118, HU-01 de M-06)', () => {
  let app: INestApplication<Server>;
  const registrar = jest.fn<Promise<string>, [unknown]>();

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        GamificacionModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AuditoriaAdministrativaPort)
      .useValue({ registrar })
      .overrideProvider(SesionRepository)
      .useValue({
        buscarActivaPorTokenHash: (token: string) =>
          sesiones[token]
            ? {
                id_sesion: sesiones[token].id,
                id_usuario: sesiones[token].idUsuario,
                csrf_token_hash: 'csrf',
                alcance_sesion: AlcanceSesion.COMPLETA,
                estado_aplicacion: 'ACTIVA',
                obtenerMotivoExpiracion: () =>
                  token === 'vencida' ? MotivoCierre.SEGUNDO_PLANO : null,
              }
            : null,
        registrarActividad: () => true,
        cerrarActiva: () => true,
      })
      .overrideProvider(UsuarioRepository)
      .useValue({
        buscarPorId: (id: string) => ({
          id_usuario: id,
          rol: id === PERSONAL ? Rol.ADMINISTRATIVO : Rol.ESTUDIANTE,
          estadoCuenta: EstadoCuenta.ACTIVA,
        }),
      })
      .overrideProvider(SessionConfig)
      .useValue({ obtenerLimiteSegundoPlanoMinutos: () => 15 })
      .overrideProvider(SessionCookieConfig)
      .useValue({ obtenerNombreCookie: () => 'sid' })
      .overrideProvider(SessionTokenHasher)
      .useValue({
        hash: (t: string) => t,
        compare: (t: string, hash: string) => t === hash,
      })
      .compile();
    app = modulo.createNestApplication<INestApplication<Server>>();
    instalarFiltroGlobalDeBrisa(app);
    app.use(cookieParser());
    await app.listen(0, '127.0.0.1');
  });

  beforeEach(() => {
    gamificacionCaida = false;
    registrar.mockReset().mockResolvedValue('id-auditoria');
  });

  afterAll(async () => {
    await app?.close();
  });

  const get = (ruta: string, token = 'ana') =>
    request(app.getHttpServer()).get(ruta).set('Cookie', `sid=${token}`);

  const AJENO = {
    statusCode: 403,
    message:
      'Acceso denegado. El recurso narrativo no pertenece al usuario autenticado.',
  };

  it('cada estudiante lee lo suyo', async () => {
    await get(`/m06-prueba/${DE_ANA}`, 'ana').expect(200);
    await get(`/m06-prueba/${DE_BETO}`, 'beto').expect(200);
    expect(registrar).not.toHaveBeenCalled();
  });

  it.each([
    ['ana', DE_BETO, ANA],
    ['beto', DE_ANA, BETO],
  ])(
    '%s no puede leer lo del otro y queda registrado',
    async (token, recurso, actor) => {
      await get(`/m06-prueba/${recurso}`, token).expect(403).expect(AJENO);

      expect(registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'INTENTO_ACCESO_NO_AUTORIZADO',
          estado: 'DENEGADA',
          idRecurso: recurso,
          actor: expect.objectContaining({ idUsuario: actor }) as unknown,
        }),
      );
    },
  );

  it('rechaza un id_usuario ajeno en la consulta', async () => {
    await get(`/m06-prueba/${DE_ANA}?id_usuario=${BETO}`)
      .expect(403)
      .expect(AJENO);
    expect(registrar).toHaveBeenCalledTimes(1);
  });

  it('rechaza un id_usuario ajeno en el cuerpo', async () => {
    await request(app.getHttpServer())
      .post('/m06-prueba')
      .set('Cookie', 'sid=ana')
      .set('X-CSRF-Token', 'csrf')
      .send({ id_usuario: BETO })
      .expect(403)
      .expect(AJENO);
    expect(registrar).toHaveBeenCalledTimes(1);
  });

  it.each(['vencida', 'inventada'])(
    'responde 401 con sesión %s',
    async (token) => {
      const respuesta = await get(`/m06-prueba/${DE_ANA}`, token).expect(401);

      expect(respuesta.body).toMatchObject({
        statusCode: 401,
        message:
          'No existe una sesión activa. Por favor, inicie sesión nuevamente.',
      });
    },
  );

  it('responde 401 sin sesión', async () => {
    await request(app.getHttpServer()).get(`/m06-prueba/${DE_ANA}`).expect(401);
  });

  it('con M-06 caído responde 503 con el cuerpo del contrato', async () => {
    gamificacionCaida = true;
    const log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await get(`/m06-prueba/${DE_ANA}`).expect(503).expect({
      statusCode: 503,
      message:
        'Módulo de gamificación en modo degradado. Se entrega estado provisional. M02 y M03 no afectados.',
    });
    log.mockRestore();
  });

  it('rechaza con 403 un rol distinto de estudiante', async () => {
    await get(`/m06-prueba/${DE_ANA}`, 'admin').expect(403);
  });

  it('exige el token CSRF para escribir, pero no para leer', async () => {
    await request(app.getHttpServer())
      .post('/m06-prueba')
      .set('Cookie', 'sid=ana')
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .post('/m06-prueba')
      .set('Cookie', 'sid=ana')
      .set('X-CSRF-Token', 'csrf')
      .send({})
      .expect(201);
  });
});
