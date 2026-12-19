import type {
  NotificacionHistorial,
  NuevaNotificacionHistorial,
} from '../../domain/entities/notificacion-historial.entity';
import type { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';
import { ActualizarEstadoNotificacionUseCase } from './actualizar-estado-notificacion.use-case';
import { ConsultarHistorialPropioUseCase } from './consultar-historial-propio.use-case';
import { MarcarNotificacionLeidaUseCase } from './marcar-notificacion-leida.use-case';
import {
  RegistrarAvisoNuevoEstudianteUseCase,
  TEXTO_NUEVO_ESTUDIANTE,
} from './registrar-aviso-nuevo-estudiante.use-case';
import { RegistrarNotificacionHistorialUseCase } from './registrar-notificacion-historial.use-case';

const base: NotificacionHistorial = {
  idNotificacion: '7a1d8f4e-2b0c-4c8e-9a43-0d6f5b1e2c01',
  idUsuario: '3d60816b-945b-4f85-91d3-5bfa1656e111',
  rolDestinatario: 'ESTUDIANTE',
  tipoMensaje: 'RECORDATORIO_USO',
  idMensaje: null,
  texto: 'Tu diario te espera.',
  evento: 'INACTIVIDAD_DIARIA',
  idEvento: '2026-12-14',
  destino: 'DIARIO',
  canal: 'WEB_PUSH',
  estadoEntrega: 'PENDIENTE',
  causa: null,
  creadoEn: new Date('2026-12-14T20:00:00Z'),
  entregadoEn: null,
  tipoInteraccion: null,
  interaccionEn: null,
  leidaEn: null,
};

type RepositorioMock = Record<
  keyof HistorialNotificacionesRepository,
  jest.Mock
>;

function repositorio(): RepositorioMock {
  return {
    registrar: jest.fn(),
    buscarPorId: jest.fn(),
    guardarEstado: jest.fn(),
    marcarLeida: jest.fn(),
    listarDeUsuario: jest.fn(),
  };
}

const sinOptOut = () =>
  ({
    desactivadas: jest.fn().mockResolvedValue(new Set<string>()),
  }) as never;

const codigoDe = async (p: Promise<unknown>) =>
  p.then(
    () => undefined,
    (e: { codigo?: string }) => e.codigo,
  );

describe('RegistrarNotificacionHistorialUseCase', () => {
  it('registra también lo no enviado, con su causa, y devuelve lo existente si se repite', async () => {
    const repo = repositorio();
    const nueva: NuevaNotificacionHistorial = {
      ...base,
      estadoEntrega: 'NO_ENVIADA',
      causa: 'OPT_OUT_ACTIVO',
      idEvento: ' 2026-12-14 ',
    };
    repo.registrar.mockResolvedValue({ creada: false, notificacion: base });

    const r = await new RegistrarNotificacionHistorialUseCase(
      repo,
      sinOptOut(),
    ).execute(nueva);

    expect(r.creada).toBe(false);
    expect(repo.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        causa: 'OPT_OUT_ACTIVO',
        idEvento: '2026-12-14',
      }),
    );
  });

  it('RF-96: con las notificaciones desactivadas registra NO_ENVIADA con OPT_OUT_ACTIVO', async () => {
    const repo = repositorio();
    repo.registrar.mockResolvedValue({ creada: true, notificacion: base });
    const preferencias = {
      desactivadas: jest.fn().mockResolvedValue(new Set([base.idUsuario])),
    };
    await new RegistrarNotificacionHistorialUseCase(repo, preferencias).execute(
      { ...base, estadoEntrega: 'GENERADA', causa: null },
    );
    expect(repo.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        estadoEntrega: 'NO_ENVIADA',
        causa: 'OPT_OUT_ACTIVO',
      }),
    );
  });

  it('RF-96: un evento que ya llega NO_ENVIADA conserva su causa aunque la preferencia esté apagada', async () => {
    const repo = repositorio();
    repo.registrar.mockResolvedValue({ creada: true, notificacion: base });
    const optOut = {
      desactivadas: jest.fn().mockResolvedValue(new Set([base.idUsuario])),
    };
    await new RegistrarNotificacionHistorialUseCase(repo, optOut).execute({
      ...base,
      estadoEntrega: 'NO_ENVIADA',
      causa: 'FUERA_DE_FRANJA',
    });
    expect(repo.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        estadoEntrega: 'NO_ENVIADA',
        causa: 'FUERA_DE_FRANJA',
      }),
    );
  });

  it('no escribe si la notificación es inválida', async () => {
    const repo = repositorio();
    const codigo = await codigoDe(
      new RegistrarNotificacionHistorialUseCase(repo, sinOptOut()).execute({
        ...base,
        estadoEntrega: 'NO_ENVIADA',
        causa: null,
      }),
    );
    expect(codigo).toBe('HISTORIAL_DATOS_INVALIDOS');
    expect(repo.registrar).not.toHaveBeenCalled();
  });
});

describe('ActualizarEstadoNotificacionUseCase', () => {
  it('aplica una transición válida con el estado leído como esperado', async () => {
    const repo = repositorio();
    repo.buscarPorId.mockResolvedValue(base);
    repo.guardarEstado.mockResolvedValue(true);
    const entregadoEn = new Date('2026-12-14T20:00:02Z');

    await new ActualizarEstadoNotificacionUseCase(repo).execute({
      idNotificacion: base.idNotificacion,
      estado: 'ENTREGADA',
      entregadoEn,
    });

    expect(repo.guardarEstado).toHaveBeenCalledWith({
      idNotificacion: base.idNotificacion,
      estadoEsperado: 'PENDIENTE',
      estado: 'ENTREGADA',
      causa: null,
      entregadoEn,
    });
  });

  it('rechaza transiciones inválidas, causa faltante, id inexistente y cambios concurrentes', async () => {
    const repo = repositorio();
    const uc = new ActualizarEstadoNotificacionUseCase(repo);
    const id = base.idNotificacion;

    repo.buscarPorId.mockResolvedValue({ ...base, estadoEntrega: 'ENTREGADA' });
    expect(
      await codigoDe(
        uc.execute({ idNotificacion: id, estado: 'FALLIDA', causa: 'X_Y' }),
      ),
    ).toBe('HISTORIAL_TRANSICION_INVALIDA');

    repo.buscarPorId.mockResolvedValue(base);
    expect(
      await codigoDe(uc.execute({ idNotificacion: id, estado: 'FALLIDA' })),
    ).toBe('HISTORIAL_DATOS_INVALIDOS');

    repo.buscarPorId.mockResolvedValue(null);
    expect(
      await codigoDe(uc.execute({ idNotificacion: id, estado: 'ENTREGADA' })),
    ).toBe('HISTORIAL_NOTIFICACION_NO_ENCONTRADA');

    repo.buscarPorId.mockResolvedValue(base);
    repo.guardarEstado.mockResolvedValue(false);
    expect(
      await codigoDe(uc.execute({ idNotificacion: id, estado: 'ENTREGADA' })),
    ).toBe('HISTORIAL_TRANSICION_INVALIDA');
  });
});

describe('ActualizarEstadoNotificacionUseCase idempotencia', () => {
  it('repetir el estado ya aplicado no escribe ni falla', async () => {
    const repo = repositorio();
    repo.buscarPorId.mockResolvedValue({ ...base, estadoEntrega: 'ENTREGADA' });
    await new ActualizarEstadoNotificacionUseCase(repo).execute({
      idNotificacion: base.idNotificacion,
      estado: 'ENTREGADA',
    });
    expect(repo.guardarEstado).not.toHaveBeenCalled();
  });

  it('si un cambio concurrente ya dejó el estado destino, no falla', async () => {
    const repo = repositorio();
    repo.buscarPorId
      .mockResolvedValueOnce(base)
      .mockResolvedValueOnce({ ...base, estadoEntrega: 'ENTREGADA' });
    repo.guardarEstado.mockResolvedValue(false);
    await expect(
      new ActualizarEstadoNotificacionUseCase(repo).execute({
        idNotificacion: base.idNotificacion,
        estado: 'ENTREGADA',
      }),
    ).resolves.toBeUndefined();
  });
});

describe('aislamiento por usuario', () => {
  it('consultar el historial usa solo el usuario de la sesión', async () => {
    const repo = repositorio();
    repo.listarDeUsuario.mockResolvedValue({ items: [], total: 0 });
    await new ConsultarHistorialPropioUseCase(repo).execute(
      'usuario-sesion',
      20,
      0,
    );
    expect(repo.listarDeUsuario).toHaveBeenCalledWith('usuario-sesion', 20, 0);
  });

  it('marcar leída pasa el usuario de la sesión y responde 404 lógico si no es suyo', async () => {
    const repo = repositorio();
    const uc = new MarcarNotificacionLeidaUseCase(repo);
    repo.marcarLeida.mockResolvedValue(null);
    expect(await codigoDe(uc.execute('otro', base.idNotificacion))).toBe(
      'HISTORIAL_NOTIFICACION_NO_ENCONTRADA',
    );
    expect(repo.marcarLeida).toHaveBeenCalledWith(
      'otro',
      base.idNotificacion,
      expect.any(Date),
    );
    repo.marcarLeida.mockResolvedValue({ ...base, leidaEn: new Date() });
    expect(
      (await uc.execute(base.idUsuario, base.idNotificacion)).leidaEn,
    ).not.toBeNull();
  });
});

describe('RegistrarAvisoNuevoEstudianteUseCase', () => {
  const estudianteRegistrado = '9c1f4a77-1d3e-4b0b-8f55-2a5d7e8b9c00';
  const idEvento = '0b6c3a52-6a4b-4e49-8a0b-6f2a3f0c9d10';

  it('crea un aviso por integrante con el id del evento y sin rastro del estudiante', async () => {
    const registrar = {
      execute: jest
        .fn<Promise<unknown>, [NuevaNotificacionHistorial]>()
        .mockResolvedValue({ creada: true }),
    };
    const equipo = {
      listarActivos: jest.fn().mockResolvedValue([
        { idUsuario: 'admin-1', rol: 'ADMINISTRATIVO' },
        { idUsuario: 'coord-1', rol: 'COORDINADOR_PSI' },
      ]),
    };

    await new RegistrarAvisoNuevoEstudianteUseCase(
      equipo,
      registrar as unknown as RegistrarNotificacionHistorialUseCase,
    ).execute(idEvento);

    expect(registrar.execute).toHaveBeenCalledTimes(2);
    const enviados = registrar.execute.mock.calls.map((c) => c[0]);
    expect(enviados.map((e) => e.idUsuario)).toEqual(['admin-1', 'coord-1']);
    for (const e of enviados) {
      expect(e).toMatchObject({
        tipoMensaje: 'NUEVO_ESTUDIANTE',
        evento: 'REGISTRO_COMPLETADO',
        idEvento,
        texto: TEXTO_NUEVO_ESTUDIANTE,
        estadoEntrega: 'GENERADA',
      });
      expect(JSON.stringify(e)).not.toContain(estudianteRegistrado);
    }
    expect(enviados[0].idNotificacion).not.toBe(enviados[1].idNotificacion);
  });

  it('RF-96: el integrante con la preferencia apagada queda NO_ENVIADA con OPT_OUT_ACTIVO y el otro GENERADA', async () => {
    const repo = repositorio();
    repo.registrar.mockResolvedValue({ creada: true });
    const optOut = {
      desactivadas: jest
        .fn<Promise<Set<string>>, [string[]]>()
        .mockImplementation((ids) =>
          Promise.resolve(new Set(ids.filter((id) => id === 'coord-1'))),
        ),
    };
    const equipo = {
      listarActivos: jest.fn().mockResolvedValue([
        { idUsuario: 'admin-1', rol: 'ADMINISTRATIVO' },
        { idUsuario: 'coord-1', rol: 'COORDINADOR_PSI' },
      ]),
    };

    await new RegistrarAvisoNuevoEstudianteUseCase(
      equipo,
      new RegistrarNotificacionHistorialUseCase(repo, optOut),
    ).execute(idEvento);

    const registrados = (
      repo.registrar.mock.calls as [NuevaNotificacionHistorial][]
    ).map(([n]) => n);
    expect(registrados).toHaveLength(2);
    expect(registrados.find((r) => r.idUsuario === 'admin-1')).toMatchObject({
      rolDestinatario: 'ADMINISTRATIVO',
      tipoMensaje: 'NUEVO_ESTUDIANTE',
      evento: 'REGISTRO_COMPLETADO',
      estadoEntrega: 'GENERADA',
      causa: null,
    });
    expect(registrados.find((r) => r.idUsuario === 'coord-1')).toMatchObject({
      rolDestinatario: 'COORDINADOR_PSI',
      tipoMensaje: 'NUEVO_ESTUDIANTE',
      evento: 'REGISTRO_COMPLETADO',
      estadoEntrega: 'NO_ENVIADA',
      causa: 'OPT_OUT_ACTIVO',
    });
  });

  it('un integrante con error no deja sin aviso a los demás', async () => {
    const registrar = {
      execute: jest
        .fn()
        .mockRejectedValueOnce(new Error('falla'))
        .mockResolvedValue({ creada: true }),
    };
    const equipo = {
      listarActivos: jest.fn().mockResolvedValue([
        { idUsuario: 'a', rol: 'ADMINISTRATIVO' },
        { idUsuario: 'b', rol: 'ADMINISTRATIVO' },
      ]),
    };
    await expect(
      new RegistrarAvisoNuevoEstudianteUseCase(
        equipo,
        registrar as unknown as RegistrarNotificacionHistorialUseCase,
      ).execute(idEvento),
    ).rejects.toBeInstanceOf(AggregateError);
    expect(registrar.execute).toHaveBeenCalledTimes(2);
  });
});
