import type {
  NotificacionHistorial,
  NuevaNotificacionHistorial,
} from '../../domain/entities/notificacion-historial.entity';
import type { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';
import { ActualizarEstadoNotificacionUseCase } from './actualizar-estado-notificacion.use-case';
import { ConsultarHistorialPropioUseCase } from './consultar-historial-propio.use-case';
import { MarcarNotificacionLeidaUseCase } from './marcar-notificacion-leida.use-case';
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
