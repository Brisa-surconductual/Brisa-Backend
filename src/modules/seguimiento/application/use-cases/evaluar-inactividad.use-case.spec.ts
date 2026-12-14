import type { ActividadChatPort } from '../../../chat/application/ports/actividad-chat.port';
import type { InactividadRepository } from '../ports/inactividad.repository';
import { EvaluarInactividadUseCase } from './evaluar-inactividad.use-case';

describe('EvaluarInactividadUseCase', () => {
  const ahora = new Date('2026-12-14T05:10:00Z');
  let repositorio: jest.Mocked<InactividadRepository>;
  let chat: jest.Mocked<ActividadChatPort>;
  let caso: EvaluarInactividadUseCase;

  beforeEach(() => {
    repositorio = {
      listarUsuarios: jest.fn(),
      evaluar: jest.fn(),
      resolver: jest.fn(),
      registrarFalloProgramado: jest.fn(),
    };
    chat = { ultimaInteraccion: jest.fn() };
    caso = new EvaluarInactividadUseCase(repositorio, chat);
  });

  it('en RF-56 solo intenta resolver la señal activa', async () => {
    repositorio.resolver.mockResolvedValue('alerta-resuelta');
    await expect(
      caso.calcular('usuario', ['INACTIVIDAD'], ahora),
    ).resolves.toMatchObject({
      indicadores: [
        {
          indicador: 'INACTIVIDAD',
          estado: 'ACTUALIZADO',
          evidencia: { accion: 'RESOLUCION' },
        },
      ],
    });
    expect(repositorio.resolver.mock.calls).toEqual([['usuario', ahora]]);
    expect(repositorio.evaluar.mock.calls).toHaveLength(0);
  });

  it('continúa con los demás estudiantes cuando la fuente de uno falla', async () => {
    repositorio.listarUsuarios.mockResolvedValue(['usuario-1', 'usuario-2']);
    chat.ultimaInteraccion
      .mockRejectedValueOnce(new Error('fuente no disponible'))
      .mockResolvedValueOnce(null);
    repositorio.evaluar.mockImplementation(async (_id, _hasta, consultar) => {
      await consultar();
    });
    await caso.ejecutarEvaluacionDiaria(ahora);
    expect(chat.ultimaInteraccion.mock.calls).toEqual([
      ['usuario-1', ahora],
      ['usuario-2', ahora],
    ]);
    expect(repositorio.registrarFalloProgramado.mock.calls).toEqual([
      ['usuario-1', 'FUENTE_NO_DISPONIBLE'],
    ]);
  });
});
