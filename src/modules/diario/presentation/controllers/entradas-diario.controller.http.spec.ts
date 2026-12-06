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
import { HistorialDiarioException } from '../../application/exceptions/historial-diario.exception';
import { ListarHistorialDiarioUseCase } from '../../application/use-cases/listar-historial-diario.use-case';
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
const consultaInvalida = {
  status: 400,
  codigo: 'DIARIO_CONSULTA_INVALIDA',
  mensaje: 'Los parámetros de consulta no son válidos.',
};
const filtroInvalido = {
  status: 400,
  codigo: 'DIARIO_FILTRO_INVALIDO',
  mensaje:
    'El valor del filtro seleccionado no es válido. Por favor, verifique las opciones disponibles.',
};
const accesoNoPermitido = {
  status: 403,
  codigo: 'DIARIO_ACCESO_NO_PERMITIDO',
  mensaje: 'No tiene permisos para acceder a las entradas de otro usuario.',
};

jest.setTimeout(30_000);

describe('GET /diario/entradas (RF-47 / RF-48)', () => {
  let app: INestApplication<Server>;

  const tieneConsentimiento = jest.fn<Promise<boolean>, [string]>();
  const listar = jest.fn<
    ReturnType<HistorialDiarioRepository['listar']>,
    Parameters<HistorialDiarioRepository['listar']>
  >();
  const obtenerTamanoPagina = jest.fn<Promise<number>, []>();
  const registrarIntentoAccesoAjeno = jest.fn<
    Promise<void>,
    [string, string | null]
  >();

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
          useValue: { tieneConsentimiento, listar, obtenerTamanoPagina },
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
    jest.resetAllMocks();
    tieneConsentimiento.mockResolvedValue(true);
    listar.mockResolvedValue({ items: [entrada], total: 1 });
    obtenerTamanoPagina.mockResolvedValue(20);
    registrarIntentoAccesoAjeno.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('devuelve la página 1 con el tamaño configurado y los metadatos de paginación', async () => {
    await obtener()
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect({
        items: [entrada],
        total: 1,
        offset: 0,
        limit: 20,
        pagina: 1,
        total_paginas: 1,
        tiene_pagina_anterior: false,
        tiene_pagina_siguiente: false,
      });

    expect(tieneConsentimiento).toHaveBeenCalledWith(estudiante);
    expect(listar).toHaveBeenCalledWith(estudiante, 1, 20, sinFiltros);
  });

  it.each(['?pagina=2', '?offset=20'])(
    'pide la misma página con pagina u offset (%s)',
    async (consulta) => {
      listar.mockResolvedValue({ items: [entrada], total: 41 });

      await obtener(consulta)
        .expect(200)
        .expect({
          items: [entrada],
          total: 41,
          offset: 20,
          limit: 20,
          pagina: 2,
          total_paginas: 3,
          tiene_pagina_anterior: true,
          tiene_pagina_siguiente: true,
        });
      expect(listar).toHaveBeenCalledWith(estudiante, 2, 20, sinFiltros);
    },
  );

  it('envía los filtros sin alterar las fechas', async () => {
    await obtener(
      '?fecha_inicio=2026-11-28&fecha_fin=2026-11-28&codigo_estado=ANSIOSO&nivel_deseo_consumo=3',
    ).expect(200);

    expect(listar).toHaveBeenCalledWith(estudiante, 1, 20, {
      fecha_inicio: '2026-11-28',
      fecha_fin: '2026-11-28',
      codigo_estado: 'ANSIOSO',
      nivel_deseo_consumo: 3,
    });
  });

  it('responde 200 vacío y cero páginas si el titular no tiene entradas', async () => {
    listar.mockResolvedValue({ items: [], total: 0 });

    await obtener().expect(200).expect({
      items: [],
      total: 0,
      offset: 0,
      limit: 20,
      pagina: 1,
      total_paginas: 0,
      tiene_pagina_anterior: false,
      tiene_pagina_siguiente: false,
    });
  });

  it('responde 200 vacío con los metadatos reales si la página está fuera de rango', async () => {
    listar.mockResolvedValue({ items: [], total: 21 });

    await obtener('?pagina=5').expect(200).expect({
      items: [],
      total: 21,
      offset: 80,
      limit: 20,
      pagina: 5,
      total_paginas: 2,
      tiene_pagina_anterior: true,
      tiene_pagina_siguiente: false,
    });
  });

  it.each([
    'limit=20',
    'pagina=1&offset=0',
    'pagina=0',
    'pagina=-1',
    'pagina=1.5',
    'pagina=1&pagina=2',
    'offset=-1',
    'offset=21',
    'offset=0&offset=20',
    'pagina=2147483648',
  ])('rechaza la página mal formada (%s)', async (consulta) => {
    await obtener('?' + consulta)
      .expect(400)
      .expect(consultaInvalida);
    expect(listar).not.toHaveBeenCalled();
  });

  it.each([
    'fecha_inicio=2026-02-30',
    'fecha_fin=26-11-28',
    'nivel_deseo_consumo=0',
    'nivel_deseo_consumo=6',
    'codigo_estado=%20',
  ])(
    'rechaza el filtro inválido con el texto de RF-47 (%s)',
    async (consulta) => {
      await obtener('?' + consulta)
        .expect(400)
        .expect(filtroInvalido);
      expect(listar).not.toHaveBeenCalled();
    },
  );

  it('rechaza un rango de fechas invertido con el texto de RF-47', async () => {
    await obtener('?fecha_inicio=2026-11-29&fecha_fin=2026-11-28')
      .expect(400)
      .expect({
        status: 400,
        codigo: 'DIARIO_RANGO_FECHAS_INVALIDO',
        mensaje:
          'El rango de fechas es inválido. La fecha de inicio debe ser igual o anterior a la fecha de fin.',
      });
    expect(listar).not.toHaveBeenCalled();
  });

  it('mapea un estado emocional inexistente rechazado por la base', async () => {
    listar.mockRejectedValue(
      new HistorialDiarioException('DIARIO_FILTRO_INVALIDO'),
    );

    await obtener('?codigo_estado=INEXISTENTE')
      .expect(400)
      .expect(filtroInvalido);
  });

  it('exige consentimiento vigente y no consulta las entradas sin él', async () => {
    tieneConsentimiento.mockResolvedValue(false);

    await obtener().expect(403).expect({
      status: 403,
      codigo: 'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
      mensaje: 'Debe aceptar el consentimiento informado para usar el diario.',
    });
    expect(obtenerTamanoPagina).not.toHaveBeenCalled();
    expect(listar).not.toHaveBeenCalled();
  });

  it('responde 500 con el texto de RF-47 si falla la persistencia', async () => {
    const logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    try {
      listar.mockRejectedValue(
        new HistorialDiarioException('DIARIO_HISTORIAL_NO_DISPONIBLE', {
          cause: new Error('sin conexión'),
        }),
      );

      await obtener().expect(500).expect({
        status: 500,
        codigo: 'DIARIO_HISTORIAL_NO_DISPONIBLE',
        mensaje:
          'No fue posible cargar el historial del diario en este momento. Intente nuevamente más tarde.',
      });
      expect(logError).toHaveBeenCalled();
    } finally {
      logError.mockRestore();
    }
  });

  it.each([
    ['otro UUID', 'id_usuario=' + otroEstudiante, otroEstudiante],
    [
      'el propio y otro',
      'id_usuario=' + estudiante + '&id_usuario=' + otroEstudiante,
      null,
    ],
    ['un texto que no es UUID', 'id_usuario=cualquier-cosa', null],
  ])(
    'deniega y audita el intento de leer otro historial (%s)',
    async (_caso, consulta, objetivo) => {
      await obtener('?' + consulta)
        .expect(403)
        .expect(accesoNoPermitido);

      expect(registrarIntentoAccesoAjeno).toHaveBeenCalledWith(
        estudiante,
        objetivo,
      );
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
      await obtener('?id_usuario=' + otroEstudiante)
        .expect(403)
        .expect(accesoNoPermitido);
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
