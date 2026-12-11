import {
  rechazoHttp,
  comoHttpException,
} from '../../../../../test/support/excepciones-http';
import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import type { AuditoriaService } from '../../application/services/auditoria.service';
import type { VerificarAccesoIndividualUseCase } from '../../application/use-cases/acceso-individual/verificar-acceso-individual.use-case';
import { AlcancePermiso } from '../../domain/enums/alcance-permiso.enum';
import {
  ALCANCE_PERMISO_KEY,
  CODIGO_PERMISO_KEY,
  MENSAJE_PERMISO_KEY,
  MENSAJE_SIN_PERMISO_INDIVIDUAL,
  PermisoIndividualGuard,
} from './permiso-individual.guard';

describe('PermisoIndividualGuard', () => {
  const idUsuario = 'a0000000-0000-4000-8000-000000000002';
  let verificar: { execute: jest.Mock };
  let auditoria: { registrarIntento: jest.Mock };
  let guard: PermisoIndividualGuard;
  let mensajeConfigurado: string | undefined;
  let codigoConfigurado: string | undefined;
  let alcanceConfigurado: AlcancePermiso;

  const responder = (permitido: boolean, modalidad = 'POR_PERMISO') =>
    verificar.execute.mockResolvedValue({ permitido, modalidad });

  const contexto = (
    rol: string,
    request: { params?: object; query?: object; body?: object } = {},
  ) => {
    const req = {
      params: {},
      query: {},
      body: {},
      path: '/ruta',
      ip: '127.0.0.1',
      socket: {},
      ...request,
      autenticacion: {
        usuario: { id_usuario: idUsuario, rol },
        sesion: { id_sesion: 's0000000-0000-4000-8000-000000000001' },
      },
    };
    return {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
  };

  beforeEach(() => {
    verificar = { execute: jest.fn() };
    responder(true);
    auditoria = { registrarIntento: jest.fn().mockResolvedValue(undefined) };
    mensajeConfigurado = undefined;
    codigoConfigurado = undefined;
    alcanceConfigurado = AlcancePermiso.ACCESO_INDIVIDUAL;
    const reflector = new Reflector();
    jest
      .spyOn(reflector, 'getAllAndOverride')
      .mockImplementation((clave: unknown) => {
        if (clave === ALCANCE_PERMISO_KEY) return alcanceConfigurado;
        if (clave === MENSAJE_PERMISO_KEY) return mensajeConfigurado;
        if (clave === CODIGO_PERMISO_KEY) return codigoConfigurado;
        return undefined;
      });
    guard = new PermisoIndividualGuard(
      reflector,
      verificar as unknown as VerificarAccesoIndividualUseCase,
      auditoria as unknown as AuditoriaService,
    );
  });

  it.each([Rol.ADMINISTRATIVO, Rol.COORDINADOR_PSI])(
    'anota en la petición la modalidad con la que dejó pasar a %s (R9)',
    async (rol) => {
      responder(true, 'ABIERTA');
      const ejecucion = contexto(rol, {
        params: { codigo_participante: 'P-1' },
      });
      await expect(guard.canActivate(ejecucion)).resolves.toBe(true);
      expect(
        ejecucion.switchToHttp().getRequest<{ modalidadAcceso?: string }>()
          .modalidadAcceso,
      ).toBe('ABIERTA');
    },
  );

  it.each([
    [
      'params.codigo_participante',
      { params: { codigo_participante: 'p-7f3a91c2' } },
    ],
    ['params.id_participante', { params: { id_participante: 'P-7F3A91C2' } }],
    [
      'query.codigo_participante',
      { query: { codigo_participante: 'P-7F3A91C2' } },
    ],
    [
      'body.codigo_participante',
      { body: { codigo_participante: 'P-7F3A91C2' } },
    ],
  ])('toma el participante de %s', async (_origen, request) => {
    await expect(
      guard.canActivate(contexto(Rol.ADMINISTRATIVO, request)),
    ).resolves.toBe(true);
    expect(verificar.execute).toHaveBeenCalledWith(
      idUsuario,
      Rol.ADMINISTRATIVO,
      { codigo: 'P-7F3A91C2' },
      AlcancePermiso.ACCESO_INDIVIDUAL,
    );
  });

  it('usa la sesión de chat cuando la ruta no trae código', async () => {
    const idSesion = '33333333-3333-4333-8333-333333333333';
    await guard.canActivate(
      contexto(Rol.ADMINISTRATIVO, { params: { id_sesion: idSesion } }),
    );
    expect(verificar.execute).toHaveBeenCalledWith(
      idUsuario,
      Rol.ADMINISTRATIVO,
      { idSesion },
      AlcancePermiso.ACCESO_INDIVIDUAL,
    );
  });

  it('niega con 403 y audita si el ADMINISTRATIVO no tiene permiso vigente', async () => {
    responder(false);
    const error = await guard
      .canActivate(
        contexto(Rol.ADMINISTRATIVO, {
          params: { codigo_participante: 'P-1' },
        }),
      )
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect(
      comoHttpException(error as ForbiddenException).getResponse(),
    ).toEqual({
      status: 403,
      codigo: 'SIN_PERMISO_INDIVIDUAL',
      mensaje: MENSAJE_SIN_PERMISO_INDIVIDUAL,
    });
    expect(auditoria.registrarIntento).toHaveBeenCalledWith(
      expect.objectContaining({ idUsuario }),
      expect.objectContaining({
        accion: 'INTENTO_ACCESO_NO_AUTORIZADO',
        severidad: 'ALTA',
      }),
      'DENEGADA',
    );
  });

  it('usa el mensaje configurado en el decorador', async () => {
    responder(false);
    mensajeConfigurado = 'Mensaje propio de la ruta.';
    const error = await guard
      .canActivate(
        contexto(Rol.ADMINISTRATIVO, {
          params: { codigo_participante: 'P-1' },
        }),
      )
      .catch((e: unknown) => e);
    expect(
      comoHttpException(error as ForbiddenException).getResponse(),
    ).toMatchObject({
      codigo: 'SIN_PERMISO_INDIVIDUAL',
      mensaje: 'Mensaje propio de la ruta.',
    });
  });

  it('usa el código configurado y verifica el alcance declarado (RF-130)', async () => {
    responder(false);
    alcanceConfigurado = AlcancePermiso.PROGRESION_NARRATIVA;
    codigoConfigurado = 'SIN_PERMISO_NARRATIVA';
    mensajeConfigurado =
      'Se requiere permiso explícito para consultar la progresión narrativa individual.';
    const error = await guard
      .canActivate(
        contexto(Rol.ADMINISTRATIVO, {
          params: { codigo_participante: 'P-1' },
        }),
      )
      .catch((e: unknown) => e);
    expect(verificar.execute).toHaveBeenCalledWith(
      idUsuario,
      Rol.ADMINISTRATIVO,
      { codigo: 'P-1' },
      AlcancePermiso.PROGRESION_NARRATIVA,
    );
    expect(
      comoHttpException(error as ForbiddenException).getResponse(),
    ).toEqual({
      status: 403,
      codigo: 'SIN_PERMISO_NARRATIVA',
      mensaje:
        'Se requiere permiso explícito para consultar la progresión narrativa individual.',
    });
    expect(auditoria.registrarIntento).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        detalle: expect.objectContaining({
          alcance: 'PROGRESION_NARRATIVA',
        }) as unknown,
      }),
      'DENEGADA',
    );
  });

  it('niega si no se puede identificar al participante', async () => {
    responder(false);
    await expect(
      rechazoHttp(guard.canActivate(contexto(Rol.ADMINISTRATIVO))),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(verificar.execute).toHaveBeenCalledWith(
      idUsuario,
      Rol.ADMINISTRATIVO,
      null,
      AlcancePermiso.ACCESO_INDIVIDUAL,
    );
  });

  it('deja que el pipe rechace con 400 un id_sesion mal formado', async () => {
    responder(false);
    await expect(
      guard.canActivate(
        contexto(Rol.ADMINISTRATIVO, { params: { id_sesion: 'no-uuid' } }),
      ),
    ).resolves.toBe(true);
    expect(auditoria.registrarIntento).not.toHaveBeenCalled();
  });

  it('niega a cualquier otro rol', async () => {
    responder(false);
    await expect(
      rechazoHttp(
        guard.canActivate(
          contexto(Rol.ESTUDIANTE, { params: { codigo_participante: 'P-1' } }),
        ),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
