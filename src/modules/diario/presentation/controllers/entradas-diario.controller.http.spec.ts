import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { Server } from 'node:http';
import { SessionConfig } from '../../../usuarios/application/ports/session-config';
import { SessionCookieConfig } from '../../../usuarios/application/ports/session-cookie-config';
import { SessionTokenHasher } from '../../../usuarios/application/ports/session-token-hasher';
import { AlcanceSesion } from '../../../usuarios/domain/enums/alcance-sesion.enum';
import { EstadoCuenta } from '../../../usuarios/domain/enums/estado-cuenta';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { SesionRepository } from '../../../usuarios/domain/repositories/sesion.repository';
import { UsuarioRepository } from '../../../usuarios/domain/repositories/user.repository';
import { ListarHistorialDiarioUseCase } from '../../application/use-cases/listar-historial-diario.use-case';
import { ConsultaHistorialInvalidaError } from '../../domain/exceptions/consulta-historial-invalida.error';
import { AuditoriaDiarioRepository } from '../../domain/repositories/auditoria-diario.repository';
import { HistorialDiarioRepository } from '../../domain/repositories/historial-diario.repository';
import { EntradasDiarioController } from './entradas-diario.controller';

const ruta = '/diario/entradas';
const estudiante = '3d60816b-945b-4f85-91d3-5bfa1656e111';
const otroEstudiante = '3d60816b-945b-4f85-91d3-5bfa1656e222';
const entrada = {
  id_entrada: '5b0e8c1a-7d2f-4e63-9a1b-2c3d4e5f6a7b',
  contenido_texto: 'Entrada propia.',
  conteo_palabras: 2,
  estado_emocional: { codigo_estado: 'ANSIOSO', etiqueta: 'Etiqueta anterior' },
  nivel_deseo_consumo: null,
  deseo_no_seguro: true,
  fecha_hora_registro: '2026-11-29T04:30:00.000Z',
};
const sinFiltros = {
  fecha_inicio: null,
  fecha_fin: null,
  codigo_estado: null,
  nivel_deseo_consumo: null,
};

jest.setTimeout(30_000);

describe('GET /diario/entradas', () => {
  let app: INestApplication<Server>;

  const listar = jest.fn<
    ReturnType<HistorialDiarioRepository['listar']>,
    Parameters<HistorialDiarioRepository['listar']>
  >();
  const obtenerTamanoPagina = jest.fn<Promise<number>, []>();
  const registrarIntentoAccesoAjeno = jest.fn<Promise<void>, [string]>();

  const obtener = (sufijo = '', cookie = 'sid=estudiante') =>
    request(app.getHttpServer())
      .get(ruta + sufijo)
      .set('Cookie', cookie);

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [EntradasDiarioController],
      providers: [
        ListarHistorialDiarioUseCase,
        {
          provide: HistorialDiarioRepository,
          useValue: { listar, obtenerTamanoPagina },
        },
        {
          provide: AuditoriaDiarioRepository,
          useValue: { registrarIntentoAccesoAjeno },
        },
        {
          provide: SesionRepository,
          useValue: {
            buscarActivaPorTokenHash: (token: string) => ({
              id_sesion: token,
              id_usuario: token === 'estudiante' ? estudiante : otroEstudiante,
              csrf_token_hash: 'csrf-hash',
              alcance_sesion: AlcanceSesion.LIMITADA,
              obtenerMotivoExpiracion: () => null,
            }),
            registrarActividad: () => true,
          },
        },
        {
          provide: UsuarioRepository,
          useValue: {
            buscarPorId: (id: string) => ({
              rol: id === estudiante ? Rol.ESTUDIANTE : Rol.ADMINISTRATIVO,
              estadoCuenta: EstadoCuenta.ACTIVA,
              consentimeintoAceptado: false,
            }),
          },
        },
        {
          provide: SessionConfig,
          useValue: { obtenerLimiteSegundoPlanoMinutos: () => 15 },
        },
        {
          provide: SessionCookieConfig,
          useValue: { obtenerNombreCookie: () => 'sid' },
        },
        {
          provide: SessionTokenHasher,
          useValue: { hash: (token: string) => token },
        },
      ],
    }).compile();
    app = modulo.createNestApplication<INestApplication<Server>>();
    app.use(cookieParser());
    await app.listen(0, '127.0.0.1');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    listar.mockResolvedValue({ items: [entrada], total: 1 });
    obtenerTamanoPagina.mockResolvedValue(20);
    registrarIntentoAccesoAjeno.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('permite al titular con sesión limitada y sin consentimiento leer con el tamaño por defecto', async () => {
    await obtener()
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect({ items: [entrada], total: 1, offset: 0, limit: 20 });

    expect(listar).toHaveBeenCalledWith(estudiante, 1, 20, sinFiltros);
  });

  it('envía filtros y convierte offset en página sin alterar las fechas', async () => {
    listar.mockResolvedValue({ items: [], total: 1 });
    await obtener(
      '?offset=100&limit=100&fecha_inicio=2026-11-28&fecha_fin=2026-11-28&codigo_estado=ANSIOSO&nivel_deseo_consumo=3',
    )
      .expect(200)
      .expect({ items: [], total: 1, offset: 100, limit: 100 });

    expect(listar).toHaveBeenCalledWith(estudiante, 2, 100, {
      fecha_inicio: '2026-11-28',
      fecha_fin: '2026-11-28',
      codigo_estado: 'ANSIOSO',
      nivel_deseo_consumo: 3,
    });
    expect(obtenerTamanoPagina).not.toHaveBeenCalled();
  });

  it('devuelve 200 cuando el titular no tiene entradas', async () => {
    listar.mockResolvedValue({ items: [], total: 0 });
    await obtener().expect(200).expect({
      items: [],
      total: 0,
      offset: 0,
      limit: 20,
    });
  });

  it.each([
    'offset=-1',
    'offset=21',
    'offset=2147483647&limit=1',
    'limit=0',
    'limit=101',
    'limit=2.5',
    'limit=20&limit=40',
    'fecha_inicio=2026-02-30',
    'fecha_inicio=2026-11-29&fecha_fin=2026-11-28',
    'nivel_deseo_consumo=0',
    'nivel_deseo_consumo=6',
    'codigo_estado=%20',
  ])('rechaza parámetros inválidos (%s)', async (query) => {
    await obtener('?' + query)
      .expect(400)
      .expect({
        status: 400,
        codigo: 'DIARIO_CONSULTA_INVALIDA',
        mensaje: 'Los parámetros de consulta no son válidos.',
      });

    expect(listar).not.toHaveBeenCalled();
  });

  it('mapea un código emocional no reconocido al error del contrato', async () => {
    listar.mockRejectedValueOnce(new ConsultaHistorialInvalidaError());
    await obtener('?codigo_estado=INEXISTENTE').expect(400).expect({
      status: 400,
      codigo: 'DIARIO_CONSULTA_INVALIDA',
      mensaje: 'Los parámetros de consulta no son válidos.',
    });
  });

  it.each([
    'id_usuario=' + otroEstudiante,
    'id_usuario=' + estudiante + '&id_usuario=' + otroEstudiante,
  ])(
    'deniega y audita los intentos explícitos de leer otro historial (%s)',
    async (query) => {
      await obtener('?' + query)
        .expect(403)
        .expect({
          status: 403,
          codigo: 'DIARIO_ACCESO_NO_PERMITIDO',
          mensaje:
            'No tienes permiso para consultar el historial de otro usuario.',
        });

      expect(registrarIntentoAccesoAjeno).toHaveBeenCalledWith(estudiante);
      expect(listar).not.toHaveBeenCalled();
    },
  );

  it('deniega aunque falle la bitácora y registra el fallo en el log', async () => {
    const logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    registrarIntentoAccesoAjeno.mockRejectedValueOnce(
      new Error('sin conexión'),
    );
    try {
      await obtener('?id_usuario=' + otroEstudiante).expect(403);
      expect(logError).toHaveBeenCalledWith(
        expect.stringContaining(estudiante),
      );
      expect(listar).not.toHaveBeenCalled();
    } finally {
      logError.mockRestore();
    }
  });

  it('usa la sesión aunque se envíe un selector propio o un parámetro desconocido', async () => {
    await obtener(
      '?id_usuario=' + estudiante + '&idUsuario=' + otroEstudiante,
    ).expect(200);
    expect(listar).toHaveBeenCalledWith(estudiante, 1, 20, sinFiltros);
    expect(registrarIntentoAccesoAjeno).not.toHaveBeenCalled();
  });

  it('no expone una ruta de consulta por identificador de entrada', async () => {
    await obtener('/' + entrada.id_entrada).expect(404);
    expect(listar).not.toHaveBeenCalled();
  });

  it('deniega a quien no tiene cookie autenticada', async () => {
    await request(app.getHttpServer()).get(ruta).expect(401);
    expect(listar).not.toHaveBeenCalled();
  });

  it('deniega a un usuario con rol administrativo', async () => {
    await obtener('', 'sid=administrativo').expect(403);
    expect(listar).not.toHaveBeenCalled();
  });
});
