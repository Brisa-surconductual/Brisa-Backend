import { instalarFiltroGlobalDeBrisa } from '../../../../../test/support/excepciones-http';
import {
  BadRequestException,
  type CanActivate,
  Controller,
  Delete,
  type ExecutionContext,
  ForbiddenException,
  Get,
  type INestApplication,
  Injectable,
  Patch,
  Post,
} from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import {
  SIN_AUDITORIA_GENERAL,
  SinAuditoriaGeneral,
} from '../../../../shared/presentation/decorators/sin-auditoria-general.decorator';
import { AuditoriaService } from '../../application/services/auditoria.service';
import { CohortesController } from '../controllers/cohortes.controller';
import { ConfiguracionNotificacionesController } from '../controllers/configuracion/configuracion-notificaciones.controller';
import { ConfiguracionUmbralesController } from '../controllers/configuracion/configuracion-umbrales.controller';
import { ContenidoNarrativoController } from '../controllers/contenido-narrativo.controller';
import { GestionAlertasController } from '../controllers/gestion-alertas/gestion-alertas.controller';
import { MensajesNotificacionController } from '../controllers/mensajes-notificacion.controller';
import { ParticipantesCohorteController } from '../controllers/participantes-cohorte.controller';
import { PermisosIndividualesController } from '../controllers/permisos-individuales/permisos-individuales.controller';
import { AuditoriaGeneralInterceptor } from './auditoria-general.interceptor';

/*
 * RF-123: toda escritura con sesión, de cualquier módulo, queda en la
 * bitácora. Se prueba por HTTP real con controladores de prueba.
 */

const ID_USUARIO = 'e37c76d5-933c-4da6-9efe-be72a425fea9';
const ID_SESION = 'd49cb8b3-b36f-4914-9377-51161f580d55';
const ID_CRONOGRAMA = '6f0c3c9e-8f5a-4c55-9d43-0a1b2c3d4e5f';
const SEGMENTO_LARGO = 'segmento-muy-largo-'.repeat(8);

@Controller('cronograma')
class CronogramaPruebaController {
  @Get('cronogramas')
  listar() {
    return [];
  }

  @Post('cronogramas')
  crear() {
    return { id: ID_CRONOGRAMA };
  }

  @Patch('cronogramas/:id_cronograma')
  editar() {
    return { editado: true };
  }

  @Delete('cronogramas/:id_cronograma/unidades/:orden')
  eliminar() {
    return { eliminado: true };
  }

  @Post('invalido')
  invalido() {
    throw new BadRequestException({ codigo: 'DATOS_INVALIDOS' });
  }

  @Post('prohibido')
  prohibido() {
    throw new ForbiddenException();
  }

  @Post(SEGMENTO_LARGO)
  largo() {
    return {};
  }

  @SinAuditoriaGeneral()
  @Post('latido')
  latido() {
    return {};
  }
}

@SinAuditoriaGeneral()
@Controller('auditado-propio')
class AuditadoPropioController {
  @Post()
  crear() {
    return {};
  }
}

/** Simula SessionAuthGuard: sin el encabezado, la petición no tiene sesión. */
@Injectable()
class SesionPruebaGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string>;
      autenticacion?: object;
    }>();
    if (req.headers['x-prueba-sesion'])
      req.autenticacion = {
        usuario: { id_usuario: ID_USUARIO, rol: 'ADMINISTRATIVO' },
        sesion: { id_sesion: ID_SESION },
      };
    return true;
  }
}

const auditoria = {
  registrarDiferido: jest.fn<
    Promise<string>,
    [unknown, Record<string, unknown>]
  >(),
};

describe('AuditoriaGeneralInterceptor (RF-123)', () => {
  let app: INestApplication;
  let http: Server;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [CronogramaPruebaController, AuditadoPropioController],
      providers: [
        { provide: AuditoriaService, useValue: auditoria },
        { provide: APP_GUARD, useClass: SesionPruebaGuard },
        { provide: APP_INTERCEPTOR, useClass: AuditoriaGeneralInterceptor },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    instalarFiltroGlobalDeBrisa(app);
    await app.init();
    http = app.getHttpServer() as Server;
  });

  afterAll(() => app.close());

  beforeEach(() => {
    auditoria.registrarDiferido.mockReset().mockResolvedValue('ENCOLADO');
  });

  const conSesion = (peticion: request.Test) =>
    peticion.set('x-prueba-sesion', '1');

  it.each([
    [
      'post',
      '/cronograma/cronogramas',
      'REGISTRO',
      '/cronograma/cronogramas',
      null,
    ],
    [
      'patch',
      `/cronograma/cronogramas/${ID_CRONOGRAMA}`,
      'MODIFICACION',
      '/cronograma/cronogramas/:id_cronograma',
      ID_CRONOGRAMA,
    ],
    [
      'delete',
      `/cronograma/cronogramas/${ID_CRONOGRAMA}/unidades/3`,
      'ELIMINACION',
      '/cronograma/cronogramas/:id_cronograma/unidades/:orden',
      ID_CRONOGRAMA,
    ],
  ] as const)(
    '%s %s registra %s con la plantilla de la ruta',
    async (metodo, ruta, accion, plantilla, idRecurso) => {
      await conSesion(request(http)[metodo](`${ruta}?correo=x@y.co`))
        .send({ respuesta: 'dato de salud' })
        .expect((res) => expect(res.status).toBeLessThan(300));

      expect(auditoria.registrarDiferido.mock.calls).toEqual([
        [
          {
            idUsuario: ID_USUARIO,
            idSesion: ID_SESION,
            direccionIp: expect.any(String) as string,
          },
          {
            accion,
            recurso: plantilla,
            idRecurso,
            estado: 'EXITOSA',
            detalle: { metodo: metodo.toUpperCase(), uri: plantilla },
          },
        ],
      ]);
      // Nunca guarda el cuerpo ni la consulta.
      expect(
        JSON.stringify(auditoria.registrarDiferido.mock.calls),
      ).not.toMatch(/dato de salud|correo|x@y\.co/);
    },
  );

  it('una consulta no se registra', async () => {
    await conSesion(request(http).get('/cronograma/cronogramas')).expect(200);

    expect(auditoria.registrarDiferido).not.toHaveBeenCalled();
  });

  it('sin sesión no se registra', async () => {
    await request(http).post('/cronograma/cronogramas').expect(201);

    expect(auditoria.registrarDiferido).not.toHaveBeenCalled();
  });

  it('la marca en el handler o en el controlador excluye la escritura', async () => {
    await conSesion(request(http).post('/cronograma/latido')).expect(201);
    await conSesion(request(http).post('/auditado-propio')).expect(201);

    expect(auditoria.registrarDiferido).not.toHaveBeenCalled();
  });

  it('un rechazo de validación queda FALLIDA y la respuesta no cambia', async () => {
    const respuesta = await conSesion(
      request(http).post('/cronograma/invalido'),
    ).expect(400);

    expect(respuesta.body).toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    expect(auditoria.registrarDiferido.mock.calls[0][1]).toMatchObject({
      accion: 'REGISTRO',
      estado: 'FALLIDA',
    });
  });

  it('un 403 del handler queda DENEGADA', async () => {
    await conSesion(request(http).post('/cronograma/prohibido')).expect(403);

    expect(auditoria.registrarDiferido.mock.calls[0][1]).toMatchObject({
      estado: 'DENEGADA',
    });
  });

  it('si la auditoría falla o no termina, la respuesta sale igual', async () => {
    auditoria.registrarDiferido.mockReturnValue(new Promise(() => {}));

    await conSesion(request(http).post('/cronograma/cronogramas')).expect(201);

    auditoria.registrarDiferido.mockRejectedValue(new Error('sin bitácora'));
    await conSesion(request(http).post('/cronograma/cronogramas')).expect(201);
  });

  it('recorta el recurso a la longitud de la columna', async () => {
    await conSesion(request(http).post(`/cronograma/${SEGMENTO_LARGO}`)).expect(
      201,
    );

    const evento = auditoria.registrarDiferido.mock.calls[0][1] as {
      recurso: string;
      detalle: { uri: string };
    };
    expect(evento.recurso).toHaveLength(100);
    expect(evento.detalle.uri).toBe(`/cronograma/${SEGMENTO_LARGO}`);
  });
});

describe('Controladores de M-8 que auditan por su cuenta', () => {
  it.each([
    CohortesController,
    ParticipantesCohorteController,
    PermisosIndividualesController,
    ConfiguracionUmbralesController,
    ConfiguracionNotificacionesController,
    GestionAlertasController,
    ContenidoNarrativoController,
    MensajesNotificacionController,
  ])('%p no se registran dos veces', (controlador) => {
    expect(Reflect.getMetadata(SIN_AUDITORIA_GENERAL, controlador)).toBe(true);
  });
});
