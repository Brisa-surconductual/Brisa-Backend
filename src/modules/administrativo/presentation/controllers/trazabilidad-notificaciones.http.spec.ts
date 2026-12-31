import {
  type ExecutionContext,
  type INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { instalarFiltroGlobalDeBrisa } from '../../../../../test/support/excepciones-http';
import { TotalesNotificacionesPort } from '../../../notificaciones/application/ports/totales-notificaciones.port';
import { totalizarNotificaciones } from '../../../notificaciones/domain/policies/totales-notificaciones.policy';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import {
  BitacoraRepository,
  ColaAuditoriaPort,
} from '../../application/ports/auditoria.port';
import { TrazabilidadNotificacionesPort } from '../../application/ports/trazabilidad-notificaciones.port';
import { AuditoriaService } from '../../application/services/auditoria.service';
import { ConsultarTrazabilidadNotificacionesUseCase } from '../../application/use-cases/consultar-trazabilidad-notificaciones.use-case';
import { M07TrazabilidadNotificacionesAdapter } from '../../infrastructure/notificaciones/m07-trazabilidad-notificaciones.adapter';
import { TrazabilidadNotificacionesController } from './trazabilidad-notificaciones.controller';

const ACTOR = 'e37c76d5-933c-4da6-9efe-be72a425fea9';
const SESION = 'd49cb8b3-b36f-4914-9377-51161f580d55';
const RUTA = '/admin/notificaciones/trazabilidad';
const PERIODO = { fecha_inicio: '2026-12-01', fecha_fin: '2026-12-14' };

jest.setTimeout(60_000);

function autenticar(ctx: ExecutionContext): boolean {
  const req = ctx.switchToHttp().getRequest<AuthenticatedSessionRequest>();
  const rol = req.header('x-prueba-rol');
  if (!rol) throw new UnauthorizedException();
  req.autenticacion = {
    usuario: { id_usuario: ACTOR, rol },
    sesion: {
      id_sesion: SESION,
      alcance_sesion: req.header('x-prueba-alcance') ?? 'COMPLETA',
    },
  } as AuthenticatedSessionRequest['autenticacion'];
  return true;
}

describe('Contrato HTTP RF-165', () => {
  let app: INestApplication;
  const consultar = jest.fn();
  const insertar = jest.fn();
  const http = () => request(app.getHttpServer() as Server);
  const pedir = (query: string | object, rol = 'ADMINISTRATIVO') =>
    http().get(RUTA).query(query).set('x-prueba-rol', rol);

  // Solo se fija la fecha: los temporizadores de la red siguen reales.
  const reloj = (instante: string) =>
    jest.useFakeTimers({
      now: new Date(instante),
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [TrazabilidadNotificacionesController],
      providers: [
        ConsultarTrazabilidadNotificacionesUseCase,
        AuditoriaService,
        {
          provide: TrazabilidadNotificacionesPort,
          useClass: M07TrazabilidadNotificacionesAdapter,
        },
        { provide: TotalesNotificacionesPort, useValue: { consultar } },
        {
          provide: BitacoraRepository,
          useValue: {
            insertar,
            enTransaccion: (operacion: (tx: object) => unknown) =>
              operacion({}),
          },
        },
        { provide: ColaAuditoriaPort, useValue: {} },
      ],
    })
      .overrideGuard(SessionAuthGuard)
      .useValue({ canActivate: autenticar })
      .compile();
    app = modulo.createNestApplication({ logger: false });
    instalarFiltroGlobalDeBrisa(app);
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });
  afterAll(() => app.close());
  afterEach(() => jest.useRealTimers());
  beforeEach(() => {
    // 31 de diciembre a las 23:59 en Colombia.
    reloj('2027-01-01T04:59:00.000Z');
    jest.clearAllMocks();
    consultar.mockResolvedValue(
      totalizarNotificaciones([
        {
          estado: 'ENTREGADA',
          causa: null,
          tipo: 'RECORDATORIO_USO',
          cantidad: 2,
        },
      ]),
    );
  });

  it.each(['ADMINISTRATIVO', 'COORDINADOR_PSI'])(
    'entrega al rol %s solo periodo y totales, sin caché, y audita',
    async (rol) => {
      const respuesta = await pedir(PERIODO, rol)
        .expect(200)
        .expect('Cache-Control', 'no-store');

      expect(respuesta.body).toEqual({
        periodo: PERIODO,
        total: 2,
        por_estado: {
          GENERADA: 0,
          PENDIENTE: 0,
          ENTREGADA: 2,
          FALLIDA: 0,
          EXPIRADA: 0,
          NO_ENVIADA: 0,
          CANCELADA: 0,
        },
        por_causa: {},
        por_tipo: { RECORDATORIO_USO: 2 },
      });
      expect(consultar).toHaveBeenCalledWith(PERIODO);
      expect(insertar).toHaveBeenCalledTimes(1);
      expect(insertar).toHaveBeenCalledWith(
        {},
        expect.objectContaining({
          accion: 'ACCESO_MODULO',
          recurso_afectado: 'TRAZABILIDAD_NOTIFICACIONES',
          estado_accion: 'EXITOSA',
        }),
        false,
      );
    },
  );

  it('acepta un periodo de un solo día', async () => {
    await pedir({
      fecha_inicio: '2026-12-01',
      fecha_fin: '2026-12-01',
    }).expect(200);
  });

  it.each([
    ['sin fechas', ''],
    ['sin fecha_fin', 'fecha_inicio=2026-12-01'],
    ['sin fecha_inicio', 'fecha_fin=2026-12-14'],
    ['otro formato', 'fecha_inicio=01-12-2026&fecha_fin=2026-12-14'],
    ['con hora', 'fecha_inicio=2026-12-01T00:00:00Z&fecha_fin=2026-12-14'],
    ['fecha inexistente', 'fecha_inicio=2026-02-30&fecha_fin=2026-03-14'],
    ['fin antes del inicio', 'fecha_inicio=2026-12-14&fecha_fin=2026-12-01'],
    [
      'fecha repetida',
      'fecha_inicio=2026-12-01&fecha_inicio=2026-12-02&fecha_fin=2026-12-14',
    ],
    [
      'filtro por usuario',
      `fecha_inicio=2026-12-01&fecha_fin=2026-12-14&id_usuario=${ACTOR}`,
    ],
  ])('responde 400 %s', async (_caso, query) => {
    const respuesta = await pedir(query).expect(400);

    expect(respuesta.body).toMatchObject({ codigo: 'PARAMETRO_INVALIDO' });
    expect(consultar).not.toHaveBeenCalled();
    expect(insertar).not.toHaveBeenCalled();
  });

  it('permite la fecha actual de Colombia aunque en UTC ya sea mañana', async () => {
    await pedir({
      fecha_inicio: '2026-12-31',
      fecha_fin: '2026-12-31',
    }).expect(200);
  });

  it.each([
    ['la fecha final', '2026-12-31', '2027-01-01'],
    ['las dos fechas', '2027-01-01', '2027-01-01'],
  ])(
    'responde 400 si %s es posterior a hoy',
    async (_caso, fecha_inicio, fecha_fin) => {
      const respuesta = await pedir({ fecha_inicio, fecha_fin }).expect(400);

      expect(respuesta.body).toMatchObject({ codigo: 'PARAMETRO_INVALIDO' });
      expect(consultar).not.toHaveBeenCalled();
      expect(insertar).not.toHaveBeenCalled();
    },
  );

  it('a las 00:00 de Colombia ya permite el día nuevo', async () => {
    reloj('2027-01-01T05:00:00.000Z');

    await pedir({
      fecha_inicio: '2027-01-01',
      fecha_fin: '2027-01-01',
    }).expect(200);
  });

  it('exige sesión, rol del equipo y alcance completo', async () => {
    await http().get(RUTA).query(PERIODO).expect(401);
    await pedir(PERIODO, 'ESTUDIANTE').expect(403);
    await pedir(PERIODO).set('x-prueba-alcance', 'LIMITADA').expect(403);
    expect(consultar).not.toHaveBeenCalled();
    expect(insertar).not.toHaveBeenCalled();
  });
});
