import { instalarFiltroGlobalDeBrisa } from '../../../../../test/support/excepciones-http';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import type { Server } from 'node:http';
import request from 'supertest';
import {
  GuiasDiarioPort,
  type GuiasUnidadDiario,
} from '../../../cronograma/application/ports/guias-diario.port';
import { SessionConfig } from '../../../usuarios/application/ports/session-config';
import { SessionCookieConfig } from '../../../usuarios/application/ports/session-cookie-config';
import { SessionTokenHasher } from '../../../usuarios/application/ports/session-token-hasher';
import { EstadoCuenta } from '../../../usuarios/domain/enums/estado-cuenta';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { SesionRepository } from '../../../usuarios/domain/repositories/sesion.repository';
import { UsuarioRepository } from '../../../usuarios/domain/repositories/user.repository';
import { RegistroDiarioException } from '../../application/exceptions/registro-diario.exception';
import { ConsultarConfiguracionDiarioUseCase } from '../../application/use-cases/consultar-configuracion-diario.use-case';
import { ConsultarEstadosEmocionalesUseCase } from '../../application/use-cases/consultar-estados-emocionales.use-case';
import { ConsultarGuiasDiarioUseCase } from '../../application/use-cases/consultar-guias-diario.use-case';
import { RegistrarEntradaDiarioUseCase } from '../../application/use-cases/registrar-entrada-diario.use-case';
import { RegistroDiarioRepository } from '../../domain/repositories/registro-diario.repository';
import type { GuiasDiario } from '../../domain/results/guias-diario';
import type { ConfiguracionDiario } from '../../domain/results/registro-diario';
import { RegistroDiarioController } from './registro-diario.controller';

const usuario = '1a7da199-454a-4626-8dff-0a29d0db76c8';
const otroUsuario = '141c7c48-2eeb-4710-97e0-699479a2fd96';
const idUnidad = '8a9b0c1d-2e3f-4a4b-8c5d-6e7f8a9b0c1d';
const ruta = '/diario/guias';
const configuracion: ConfiguracionDiario = {
  limite_palabras: 100,
  tamano_pagina: 20,
  tamano_pagina_maximo: 100,
  max_guias_visualizar: 3,
  nube_max_seleccion: 3,
};
const guia = (n: number) => ({
  idRecurso: `c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5${n}`,
  texto: `Guía ${n}`,
});
const unidad = (cantidad: number): GuiasUnidadDiario => ({
  idUnidadTemporal: idUnidad,
  nombreUnidad: 'Semana 4',
  guias: Array.from({ length: cantidad }, (_, i) => guia(i + 1)),
});

jest.setTimeout(30_000);

describe('GET /diario/guias (RF-41)', () => {
  let app: INestApplication<Server>;
  const configuracionDiario = jest.fn<Promise<ConfiguracionDiario>, [string]>();
  const guiasUnidadActual = jest.fn<
    Promise<GuiasUnidadDiario | null>,
    [string, Date]
  >();

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [RegistroDiarioController],
      providers: [
        ConsultarConfiguracionDiarioUseCase,
        ConsultarEstadosEmocionalesUseCase,
        ConsultarGuiasDiarioUseCase,
        RegistrarEntradaDiarioUseCase,
        {
          provide: RegistroDiarioRepository,
          useValue: { configuracion: configuracionDiario },
        },
        { provide: GuiasDiarioPort, useValue: { guiasUnidadActual } },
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
    await app.listen(0, '127.0.0.1');
  });

  beforeEach(() => {
    jest.resetAllMocks();
    configuracionDiario.mockResolvedValue(configuracion);
    guiasUnidadActual.mockResolvedValue(unidad(2));
  });

  afterAll(async () => {
    await app?.close();
  });

  const get = (rol = 'estudiante') =>
    request(app.getHttpServer())
      .get(ruta)
      .set('Cookie', 'sid=' + rol);

  it('devuelve las guías de la unidad actual del usuario de la sesión', async () => {
    const respuesta = await get()
      .expect(200)
      .expect('Cache-Control', 'no-store');

    expect(respuesta.body).toEqual({
      id_unidad_temporal: idUnidad,
      nombre_unidad: 'Semana 4',
      maximo: 3,
      items: [
        { id_guia: guia(1).idRecurso, tipo: 'PREGUNTA', texto: 'Guía 1' },
        { id_guia: guia(2).idRecurso, tipo: 'PREGUNTA', texto: 'Guía 2' },
      ],
    });
    expect(configuracionDiario).toHaveBeenCalledWith(usuario);
    expect(guiasUnidadActual).toHaveBeenCalledWith(usuario, expect.any(Date));
  });

  it('muestra como máximo max_guias_visualizar, en el orden del cronograma', async () => {
    guiasUnidadActual.mockResolvedValue(unidad(5));

    const body = (await get().expect(200)).body as GuiasDiario;

    expect(body.maximo).toBe(3);
    expect(body.items.map((i) => i.texto)).toEqual([
      'Guía 1',
      'Guía 2',
      'Guía 3',
    ]);
  });

  it('respeta el máximo configurado en la base', async () => {
    configuracionDiario.mockResolvedValue({
      ...configuracion,
      max_guias_visualizar: 1,
    });
    guiasUnidadActual.mockResolvedValue(unidad(3));

    const body = (await get().expect(200)).body as GuiasDiario;

    expect(body).toMatchObject({ maximo: 1, items: [{ texto: 'Guía 1' }] });
  });

  it('responde 200 con items vacío si la unidad no tiene guías', async () => {
    guiasUnidadActual.mockResolvedValue(unidad(0));

    await get().expect(200).expect({
      id_unidad_temporal: idUnidad,
      nombre_unidad: 'Semana 4',
      maximo: 3,
      items: [],
    });
  });

  it('responde 200 con unidad nula e items vacío si no hay unidad activa', async () => {
    guiasUnidadActual.mockResolvedValue(null);

    await get().expect(200).expect({
      id_unidad_temporal: null,
      nombre_unidad: null,
      maximo: 3,
      items: [],
    });
  });

  it('degrada a items vacío si el cronograma falla: las guías son opcionales', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      guiasUnidadActual.mockRejectedValue(new Error('cronograma caído'));

      await get().expect(200).expect({
        id_unidad_temporal: null,
        nombre_unidad: null,
        maximo: 3,
        items: [],
      });
      expect(warn).toHaveBeenCalledWith(
        'No se pudieron consultar las guías del Diario.',
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('responde 403 con el sobre del diario sin consentimiento vigente', async () => {
    configuracionDiario.mockRejectedValue(
      new RegistroDiarioException('DIARIO_CONSENTIMIENTO_NO_VIGENTE'),
    );

    await get().expect(403).expect({
      status: 403,
      codigo: 'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
      mensaje: 'Debe aceptar el consentimiento informado para usar el diario.',
    });
    expect(guiasUnidadActual).not.toHaveBeenCalled();
  });

  it('responde 503 si no puede leer la configuración del diario', async () => {
    configuracionDiario.mockRejectedValue(
      new RegistroDiarioException('DIARIO_NO_DISPONIBLE'),
    );

    await get().expect(503).expect({
      status: 503,
      codigo: 'DIARIO_NO_DISPONIBLE',
      mensaje: 'El diario no está disponible temporalmente.',
    });
  });

  it('rechaza usuarios anónimos y otros roles', async () => {
    await request(app.getHttpServer()).get(ruta).expect(401);
    await get('admin').expect(403);
    expect(configuracionDiario).not.toHaveBeenCalled();
    expect(guiasUnidadActual).not.toHaveBeenCalled();
  });
});
