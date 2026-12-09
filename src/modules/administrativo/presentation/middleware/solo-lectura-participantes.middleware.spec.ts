import { instalarFiltroGlobalDeBrisa } from '../../../../../test/support/excepciones-http';
import {
  All,
  Controller,
  type INestApplication,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { SesionNoActivaException } from '../../../usuarios/domain/exeption/sesion-no-activa.exception';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import { AuditoriaService } from '../../application/services/auditoria.service';
import { SoloLecturaParticipantesMiddleware } from './solo-lectura-participantes.middleware';

/*
 * RF-148: el rol administrativo consulta los datos de los participantes, pero
 * no los modifica. Se prueba el middleware por HTTP real (supertest) delante
 * de un controlador comodín que solo indica si la petición lo alcanzó.
 */

const ID_USUARIO = 'e37c76d5-933c-4da6-9efe-be72a425fea9';
const ID_SESION = 'd49cb8b3-b36f-4914-9377-51161f580d55';
const RECURSO_CHAT = '6f0c3c9e-8f5a-4c55-9d43-0a1b2c3d4e5f';
const MENSAJE_GENERICO =
  'Esta información es de solo lectura para el rol administrativo.';

@Controller()
class ComodinController {
  @All('{*ruta}')
  alcanzado() {
    return { alcanzado: true };
  }
}

const sessionAuth = {
  verificarSinRegistrarActividad: jest.fn(),
};
const auditoria = {
  registrarIntento: jest.fn<Promise<void>, unknown[]>(),
};

@Module({
  controllers: [ComodinController],
  providers: [
    SoloLecturaParticipantesMiddleware,
    { provide: SessionAuthGuard, useValue: sessionAuth },
    { provide: AuditoriaService, useValue: auditoria },
  ],
})
class PruebaSoloLecturaModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(SoloLecturaParticipantesMiddleware)
      .forRoutes({ path: '{*ruta}', method: RequestMethod.ALL });
  }
}

function sesionDe(rol: Rol) {
  sessionAuth.verificarSinRegistrarActividad.mockResolvedValue({
    sesion: { id_sesion: ID_SESION },
    usuario: { id_usuario: ID_USUARIO, rol },
  });
}

type Metodo = 'post' | 'put' | 'patch' | 'delete';
const METODOS: Metodo[] = ['post', 'put', 'patch', 'delete'];

const RUTAS_DE_PARTICIPANTE = [
  ['/diario/entradas', 'DIARIO'],
  ['/diario/sugerencias/evaluar', 'DIARIO'],
  [`/chat/sesiones/${RECURSO_CHAT}/respuestas`, 'CHAT_SESION'],
  ['/seguimiento/participantes', 'SEGUIMIENTO'],
  ['/gamificacion/progreso', 'GAMIFICACION'],
  ['/notificaciones/preferencias', 'NOTIFICACIONES'],
] as const;

describe('SoloLecturaParticipantesMiddleware (RF-148)', () => {
  let app: INestApplication;
  let http: Server;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [PruebaSoloLecturaModule],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    instalarFiltroGlobalDeBrisa(app);
    await app.init();
    http = app.getHttpServer() as Server;
  });

  afterAll(() => app.close());

  beforeEach(() => {
    jest.resetAllMocks();
    auditoria.registrarIntento.mockResolvedValue(undefined);
  });

  describe('bloqueo de escrituras', () => {
    const casos = RUTAS_DE_PARTICIPANTE.flatMap(([ruta, recurso]) =>
      METODOS.map((metodo) => [metodo, ruta, recurso] as const),
    );

    it.each(casos)(
      'ADMINISTRATIVO %s %s responde 403 sin llegar al controlador',
      async (metodo, ruta, recurso) => {
        sesionDe(Rol.ADMINISTRATIVO);

        const respuesta = await request(http)[metodo](`${ruta}?a=1`).send({
          dato: 'x',
        });

        expect(respuesta.status).toBe(403);
        expect(respuesta.headers['cache-control']).toBe('no-store');
        expect(respuesta.body).toEqual({
          status: 403,
          codigo: 'ESCRITURA_NO_PERMITIDA',
          mensaje: MENSAJE_GENERICO,
        });
        expect(auditoria.registrarIntento.mock.calls).toEqual([
          [
            {
              idUsuario: ID_USUARIO,
              idSesion: ID_SESION,
              direccionIp: expect.any(String) as string,
            },
            {
              recurso,
              idRecurso: recurso === 'CHAT_SESION' ? RECURSO_CHAT : null,
              accion: 'INTENTO_ESCRITURA_BLOQUEADO',
              // La ruta queda sin cadena de consulta.
              detalle: { metodo: metodo.toUpperCase(), uri: ruta },
            },
            'DENEGADA',
          ],
        ]);
      },
    );

    it('COORDINADOR_PSI también queda en solo lectura', async () => {
      sesionDe(Rol.COORDINADOR_PSI);

      const respuesta = await request(http).post('/diario/entradas');

      expect(respuesta.status).toBe(403);
      expect(respuesta.body).toMatchObject({
        codigo: 'ESCRITURA_NO_PERMITIDA',
      });
    });

    it('las vistas individuales usan su propio mensaje (RF-130)', async () => {
      sesionDe(Rol.ADMINISTRATIVO);

      const respuesta = await request(http).patch(
        `/admin/participantes/${RECURSO_CHAT}/progresion-narrativa`,
      );

      expect(respuesta.status).toBe(403);
      expect(respuesta.body).toEqual({
        status: 403,
        codigo: 'ESCRITURA_NO_PERMITIDA',
        mensaje:
          'La consulta de progresión narrativa individual es de solo lectura.',
      });
    });
  });

  describe('consultas con indicios de escritura (FA4)', () => {
    const PARAMETRO_INVALIDO = {
      status: 400,
      codigo: 'PARAMETRO_INVALIDO',
      mensaje:
        'La solicitud contiene datos no válidos para una consulta de solo lectura.',
    };
    const TRAZABILIDAD = `/chat/admin/sesiones/${RECURSO_CHAT}/trazabilidad`;

    it.each(['override=true', '_method=DELETE', 'OVERRIDE=1'])(
      'GET con ?%s responde 400',
      async (consulta) => {
        sesionDe(Rol.ADMINISTRATIVO);

        const respuesta = await request(http).get(
          `${TRAZABILIDAD}?${consulta}`,
        );

        expect(respuesta.status).toBe(400);
        expect(respuesta.body).toEqual(PARAMETRO_INVALIDO);
      },
    );

    it('GET con X-HTTP-Method-Override responde 400', async () => {
      sesionDe(Rol.ADMINISTRATIVO);

      const respuesta = await request(http)
        .get(TRAZABILIDAD)
        .set('X-HTTP-Method-Override', 'DELETE');

      expect(respuesta.status).toBe(400);
      expect(respuesta.body).toEqual(PARAMETRO_INVALIDO);
    });

    it('GET con cuerpo responde 400 y queda en la bitácora', async () => {
      sesionDe(Rol.ADMINISTRATIVO);

      const respuesta = await request(http)
        .get(TRAZABILIDAD)
        .send({ estado: 'CERRADA' });

      expect(respuesta.status).toBe(400);
      expect(respuesta.body).toEqual(PARAMETRO_INVALIDO);
      expect(auditoria.registrarIntento).toHaveBeenCalledTimes(1);
    });
  });

  describe('lo que no se bloquea', () => {
    it('el administrativo consulta la trazabilidad de una sesión de chat', async () => {
      const respuesta = await request(http).get(
        `/chat/admin/sesiones/${RECURSO_CHAT}/trazabilidad`,
      );

      expect(respuesta.status).toBe(200);
      expect(respuesta.body).toEqual({ alcanzado: true });
      // Una consulta normal no toca la sesión ni la bitácora.
      expect(sessionAuth.verificarSinRegistrarActividad).not.toHaveBeenCalled();
      expect(auditoria.registrarIntento).not.toHaveBeenCalled();
    });

    it('las escrituras de configuración no son datos de participante', async () => {
      const respuesta = await request(http).post('/chat/admin/flujos');

      expect(respuesta.body).toEqual({ alcanzado: true });
      expect(sessionAuth.verificarSinRegistrarActividad).not.toHaveBeenCalled();
    });

    it('el estudiante llega al controlador aunque envíe X-Role', async () => {
      sesionDe(Rol.ESTUDIANTE);

      const respuesta = await request(http)
        .post(`/chat/sesiones/${RECURSO_CHAT}/respuestas`)
        .set('X-Role', 'ADMINISTRATIVO');

      expect(respuesta.body).toEqual({ alcanzado: true });
      expect(auditoria.registrarIntento).not.toHaveBeenCalled();
    });

    it('sin sesión deja pasar para que la guarda responda 401', async () => {
      sessionAuth.verificarSinRegistrarActividad.mockRejectedValue(
        new SesionNoActivaException(),
      );

      const respuesta = await request(http).post('/chat/sesiones/iniciar');

      expect(respuesta.body).toEqual({ alcanzado: true });
      expect(auditoria.registrarIntento).not.toHaveBeenCalled();
    });

    it('un error inesperado al verificar la sesión no llega al controlador', async () => {
      sessionAuth.verificarSinRegistrarActividad.mockRejectedValue(
        new Error('base de datos caída'),
      );

      const respuesta = await request(http).post('/diario/entradas');

      expect(respuesta.status).toBe(500);
      expect(respuesta.body).not.toHaveProperty('alcanzado');
    });
  });
});
