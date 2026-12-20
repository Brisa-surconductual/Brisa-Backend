import type { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';
import { ActualizarEstadoNotificacionUseCase } from './actualizar-estado-notificacion.use-case';
import { SincronizarHistorialEnvioUseCase } from './sincronizar-historial-envio.use-case';

describe('SincronizarHistorialEnvioUseCase (RF-95)', () => {
  it.each([null, 'CANCELADA', 'GENERADA'])(
    'ignora un envío sin historial pendiente (%s)',
    async (estadoEntrega) => {
      const guardarEstado = jest.fn();
      const historial = {
        buscarPorId: jest
          .fn()
          .mockResolvedValue(estadoEntrega && { estadoEntrega }),
        guardarEstado,
      } as unknown as HistorialNotificacionesRepository;

      await new SincronizarHistorialEnvioUseCase(
        historial,
        new ActualizarEstadoNotificacionUseCase(historial),
      ).execute({
        idNotificacion: 'a',
        estado: 'EXPIRADA',
        causa: 'TTL_EXPIRADO_EN_REINTENTO',
        entregadoEn: null,
      });

      expect(guardarEstado).not.toHaveBeenCalled();
    },
  );
});
