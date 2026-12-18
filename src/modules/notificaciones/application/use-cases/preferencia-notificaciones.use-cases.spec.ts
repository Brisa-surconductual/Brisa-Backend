import type { PreferenciaNotificacionesRepository } from '../../domain/repositories/preferencia-notificaciones.repository';
import { ActualizarPreferenciaNotificacionesUseCase } from './actualizar-preferencia-notificaciones.use-case';
import { ConsultarPreferenciaNotificacionesUseCase } from './consultar-preferencia-notificaciones.use-case';

const idUsuario = '3d60816b-945b-4f85-91d3-5bfa1656e111';

function repositorio() {
  return {
    obtener: jest.fn(),
    cambiar: jest.fn(),
    desactivadas: jest.fn(),
  } satisfies Record<keyof PreferenciaNotificacionesRepository, jest.Mock>;
}

describe('Preferencia de notificaciones (RF-96)', () => {
  it('consulta solo la preferencia del usuario recibido', async () => {
    const repo = repositorio();
    repo.obtener.mockResolvedValue({ activas: true, actualizadoEn: null });
    const r = await new ConsultarPreferenciaNotificacionesUseCase(
      repo as never,
    ).execute(idUsuario);
    expect(r).toEqual({ activas: true, actualizadoEn: null });
    expect(repo.obtener).toHaveBeenCalledWith(idUsuario);
  });

  it('actualiza delegando el valor y el usuario al repositorio', async () => {
    const repo = repositorio();
    const resultado = {
      activas: false,
      actualizadoEn: new Date('2026-12-18T15:00:00Z'),
      canceladas: 3,
    };
    repo.cambiar.mockResolvedValue(resultado);
    const r = await new ActualizarPreferenciaNotificacionesUseCase(
      repo as never,
    ).execute(idUsuario, false);
    expect(r).toBe(resultado);
    expect(repo.cambiar).toHaveBeenCalledWith(idUsuario, false);
  });
});
