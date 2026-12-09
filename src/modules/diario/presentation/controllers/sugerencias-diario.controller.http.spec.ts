import { instalarFiltroGlobalDeBrisa } from '../../../../../test/support/excepciones-http';
import { type INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import type { Server } from 'node:http';
import request from 'supertest';
import { EventosDiarioChatPort } from '../../../chat/application/ports/eventos-diario-chat.port';
import { UnidadVigenteDiarioPort } from '../../../cronograma/application/ports/unidad-vigente-diario.port';
import { SessionConfig } from '../../../usuarios/application/ports/session-config';
import { SessionCookieConfig } from '../../../usuarios/application/ports/session-cookie-config';
import { SessionTokenHasher } from '../../../usuarios/application/ports/session-token-hasher';
import { EstadoCuenta } from '../../../usuarios/domain/enums/estado-cuenta';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { SesionRepository } from '../../../usuarios/domain/repositories/sesion.repository';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import { UsuarioRepository } from '../../../usuarios/domain/repositories/user.repository';
import { EvaluarSugerenciasDiarioUseCase } from '../../application/use-cases/evaluar-sugerencias-diario.use-case';
import { ResponderSugerenciaDiarioUseCase } from '../../application/use-cases/responder-sugerencia-diario.use-case';
import { SugerenciasDiarioRepository } from '../../domain/repositories/sugerencias-diario.repository';
import {
  SugerenciaDiarioError,
  type NubeSugeridaDiario,
} from '../../domain/results/sugerencia-diario';
import { SugerenciasDiarioController } from './sugerencias-diario.controller';

const usuario = '1a7da199-454a-4626-8dff-0a29d0db76c8';
const otroUsuario = '141c7c48-2eeb-4710-97e0-699479a2fd96';
const idSugerencia = '1e01dac8-19a9-4ed2-a57c-3135120196fe';
const ruta = '/diario/sugerencias';
const palabras = [
  'energía',
  'respirar',
  'tranquilidad',
  'descanso',
  'ahorro',
  'claridad',
  'constancia',
  'bienestar',
];
const nube: NubeSugeridaDiario = {
  id_sugerencia: idSugerencia,
  evento_activacion: 'CONSUMO_REPORTADO',
  categoria: 'MANEJO_RECAIDAS_AUTOCOMPASION',
  palabras,
  palabras_detalle: palabras.map((palabra) => ({ palabra, peso: 3 })),
  max_seleccion: 3,
};
const ocurrencia = {
  clave: 'id-ocurrencia',
  fecha: new Date('2026-11-30T15:00:00Z'),
};

jest.setTimeout(30_000);

describe('Sugerencias del Diario', () => {
  let app: INestApplication<Server>;
  const tieneConsentimiento = jest.fn<Promise<boolean>, [string]>();
  const evaluar = jest.fn<
    ReturnType<SugerenciasDiarioRepository['evaluar']>,
    Parameters<SugerenciasDiarioRepository['evaluar']>
  >();
  const responder = jest.fn<
    ReturnType<SugerenciasDiarioRepository['responder']>,
    Parameters<SugerenciasDiarioRepository['responder']>
  >();
  const ultimoConsumoReportado = jest.fn<
    Promise<typeof ocurrencia | null>,
    [string, Date]
  >();
  const ultimaSesionCompletada = jest.fn<
    Promise<typeof ocurrencia | null>,
    [string, Date]
  >();
  const nuevaUnidadVigente = jest.fn<
    Promise<typeof ocurrencia | null>,
    [string, Date]
  >();

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [SugerenciasDiarioController],
      providers: [
        EvaluarSugerenciasDiarioUseCase,
        ResponderSugerenciaDiarioUseCase,
        SessionAuthGuard,
        {
          provide: SugerenciasDiarioRepository,
          useValue: { tieneConsentimiento, evaluar, responder },
        },
        {
          provide: EventosDiarioChatPort,
          useValue: { ultimoConsumoReportado, ultimaSesionCompletada },
        },
        { provide: UnidadVigenteDiarioPort, useValue: { nuevaUnidadVigente } },
        {
          provide: SesionRepository,
          useValue: {
            buscarActivaPorTokenHash: (token: string) => ({
              id_sesion: token,
              id_usuario: token === 'estudiante' ? usuario : otroUsuario,
              csrf_token_hash: 'csrf-fixture',
              obtenerMotivoExpiracion: () => null,
            }),
            registrarActividad: () => true,
          },
        },
        {
          provide: UsuarioRepository,
          useValue: {
            buscarPorId: (id: string) => ({
              rol: id === usuario ? Rol.ESTUDIANTE : Rol.ADMINISTRATIVO,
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
          useValue: {
            hash: (token: string) => token,
            compare: (token: string, hash: string) => token === hash,
          },
        },
      ],
    }).compile();
    app = modulo.createNestApplication<INestApplication<Server>>();
    instalarFiltroGlobalDeBrisa(app);
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
  });

  beforeEach(() => {
    jest.resetAllMocks();
    tieneConsentimiento.mockResolvedValue(true);
    evaluar.mockResolvedValue(nube);
    ultimoConsumoReportado.mockResolvedValue(ocurrencia);
    ultimaSesionCompletada.mockResolvedValue(ocurrencia);
    nuevaUnidadVigente.mockResolvedValue(ocurrencia);
  });
  afterAll(async () => {
    await app?.close();
  });

  const post = (rol = 'estudiante') =>
    request(app.getHttpServer())
      .post(ruta + '/evaluar')
      .set('Cookie', 'sid=' + rol)
      .set('X-CSRF-Token', 'csrf-fixture');
  const patch = (id = idSugerencia) =>
    request(app.getHttpServer())
      .patch(ruta + '/' + id)
      .set('Cookie', 'sid=estudiante')
      .set('X-CSRF-Token', 'csrf-fixture');

  it.each([
    ['LOGIN', true],
    ['REAPERTURA', true],
    ['CHAT', false],
    ['CRONOGRAMA', false],
  ])(
    'conserva prioridad y evalúa inactividad según el origen %s',
    async (origen, inactividad) => {
      await post()
        .send({ origen, id_usuario: otroUsuario })
        .expect(200)
        .expect(nube);
      expect(evaluar).toHaveBeenCalledWith(
        usuario,
        [
          { ...ocurrencia, evento: 'CONSUMO_REPORTADO' },
          { ...ocurrencia, evento: 'SESION_COMPLETADA' },
          { ...ocurrencia, evento: 'NUEVA_UNIDAD_TEMPORAL' },
        ],
        inactividad,
        expect.any(Date),
      );
    },
  );

  it('responde 204 sin cuerpo con el consentimiento no vigente', async () => {
    tieneConsentimiento.mockResolvedValue(false);
    await post().send({ origen: 'REAPERTURA' }).expect(204).expect('');
    expect(ultimoConsumoReportado).not.toHaveBeenCalled();
    expect(evaluar).not.toHaveBeenCalled();
  });

  it('responde 204 sin cuerpo si no hay una sugerencia disponible', async () => {
    evaluar.mockResolvedValue(null);
    await post().send({ origen: 'LOGIN' }).expect(204).expect('');
  });

  it('conserva las demás señales si falla el lector de una fuente', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      ultimoConsumoReportado.mockRejectedValue(
        new Error('fuente no disponible'),
      );
      await post().send({ origen: 'CHAT' }).expect(200);
      expect(evaluar).toHaveBeenCalledWith(
        usuario,
        [
          { ...ocurrencia, evento: 'SESION_COMPLETADA' },
          { ...ocurrencia, evento: 'NUEVA_UNIDAD_TEMPORAL' },
        ],
        false,
        expect.any(Date),
      );
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('rechaza origen inválido, usuarios anónimos, otros roles y solicitudes sin CSRF', async () => {
    await post().send({ origen: 'JOB' }).expect(400);
    await request(app.getHttpServer())
      .post(ruta + '/evaluar')
      .send({ origen: 'LOGIN' })
      .expect(401);
    await post('admin').send({ origen: 'LOGIN' }).expect(403);
    await request(app.getHttpServer())
      .post(ruta + '/evaluar')
      .set('Cookie', 'sid=estudiante')
      .send({ origen: 'LOGIN' })
      .expect(403);
    await request(app.getHttpServer())
      .patch(ruta + '/' + idSugerencia)
      .set('Cookie', 'sid=estudiante')
      .send({ estado: 'IGNORADA' })
      .expect(403);
    expect(evaluar).not.toHaveBeenCalled();
    expect(responder).not.toHaveBeenCalled();
  });

  it.each([
    { estado: 'IGNORADA' as const, lista: undefined, esperadas: null },
    {
      estado: 'ACEPTADA' as const,
      lista: palabras.slice(0, 3),
      esperadas: palabras.slice(0, 3),
    },
  ])(
    'registra $estado para el usuario de la sesión',
    async ({ estado, lista, esperadas }) => {
      const resultado = {
        id_sugerencia: idSugerencia,
        estado,
        fecha_respuesta: '2026-11-30T21:00:00.000Z',
      };
      responder.mockResolvedValue(resultado);
      await patch()
        .send({
          estado,
          palabras_seleccionadas: lista,
          id_usuario: otroUsuario,
        })
        .expect(200)
        .expect(resultado);
      expect(responder).toHaveBeenCalledWith(usuario, idSugerencia, {
        estado,
        palabras: esperadas,
      });
    },
  );

  it.each([
    { estado: 'EXPIRADA' },
    { estado: 'ACEPTADA', palabras_seleccionadas: [] },
    { estado: 'ACEPTADA', palabras_seleccionadas: palabras.slice(0, 4) },
    { estado: 'ACEPTADA', palabras_seleccionadas: ['energía', 'energía'] },
    { estado: 'ACEPTADA', palabras_seleccionadas: [1, 'energía'] },
    { estado: 'IGNORADA', palabras_seleccionadas: ['energía'] },
  ])('valida la transición o selección %#', async (body) => {
    await patch().send(body).expect(409).expect({
      status: 409,
      codigo: 'DIARIO_SUGERENCIA_INVALIDA',
      mensaje: 'La sugerencia ya fue respondida o la selección no es válida.',
    });
    expect(responder).not.toHaveBeenCalled();
  });

  it('devuelve el mismo 404 para una sugerencia ajena o un id no válido', async () => {
    responder.mockRejectedValue(
      new SugerenciaDiarioError('DIARIO_SUGERENCIA_NO_ENCONTRADA'),
    );
    const error = {
      status: 404,
      codigo: 'DIARIO_SUGERENCIA_NO_ENCONTRADA',
      mensaje: 'La sugerencia no existe.',
    };
    await patch().send({ estado: 'IGNORADA' }).expect(404).expect(error);
    await patch('id-invalido')
      .send({ estado: 'IGNORADA' })
      .expect(404)
      .expect(error);
  });
});
