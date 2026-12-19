import { rechazoHttp } from '../../../../../test/support/excepciones-http';
import {
  AvisarNuevoEstudianteUseCase,
  ORIGEN_REGISTRO_COMPLETADO_M01,
} from './avisar-nuevo-estudiante.use-case';
import type { RegistrarAvisoNuevoEstudianteUseCase } from './registrar-aviso-nuevo-estudiante.use-case';

describe('AvisarNuevoEstudianteUseCase (contrato RF-06)', () => {
  const evento = {
    id_evento_registro: '1e6ecd32-6be8-50bf-adaf-79db4e9eacb4',
    id_usuario_estudiante: '28b0f3f1-aa44-423e-a655-6bc5947c23d1',
    fecha_registro_completo: '2026-12-18T10:00:00-05:00',
  };
  const reservar = jest.fn<Promise<boolean>, [typeof evento, string]>();
  const completar = jest.fn<Promise<void>, [string, string]>();
  const liberar = jest.fn<Promise<void>, [string, string]>();
  const registrar = jest.fn<Promise<void>, [string]>();
  const caso = new AvisarNuevoEstudianteUseCase(
    { reservar, completar, liberar },
    { execute: registrar } as unknown as RegistrarAvisoNuevoEstudianteUseCase,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    reservar.mockResolvedValue(true);
    completar.mockResolvedValue(undefined);
    liberar.mockResolvedValue(undefined);
    registrar.mockResolvedValue(undefined);
  });

  it.each([undefined, 'M01', 'M08', Symbol('M01:REGISTRO_COMPLETADO')])(
    'rechaza un origen diferente del adaptador antes de tocar persistencia',
    async (origen) => {
      await expect(
        rechazoHttp(caso.execute(evento, origen)),
      ).rejects.toMatchObject({ status: 403 });
      expect(reservar).not.toHaveBeenCalled();
      expect(registrar).not.toHaveBeenCalled();
    },
  );

  it('valida el contrato interno antes de reservar', async () => {
    await expect(
      rechazoHttp(
        caso.execute(
          { ...evento, id_usuario_estudiante: 'inválido' },
          ORIGEN_REGISTRO_COMPLETADO_M01,
        ),
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(reservar).not.toHaveBeenCalled();
  });

  it('confirma la recepción y usa únicamente el id de evento en el historial', async () => {
    await expect(
      caso.execute(evento, ORIGEN_REGISTRO_COMPLETADO_M01),
    ).resolves.toEqual({ recibido: true });
    const [, idReserva] = reservar.mock.calls[0];
    expect(registrar).toHaveBeenCalledWith(evento.id_evento_registro);
    expect(completar).toHaveBeenCalledWith(
      evento.id_evento_registro,
      idReserva,
    );
    expect(liberar).not.toHaveBeenCalled();
  });

  it('un evento repetido o reservado de forma concurrente se reconoce sin regenerar', async () => {
    reservar.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(
      Promise.all([
        caso.execute(evento, ORIGEN_REGISTRO_COMPLETADO_M01),
        caso.execute(evento, ORIGEN_REGISTRO_COMPLETADO_M01),
      ]),
    ).resolves.toEqual([{ recibido: true }, { recibido: true }]);
    expect(registrar).toHaveBeenCalledTimes(1);
    expect(completar).toHaveBeenCalledTimes(1);
  });

  it('libera la reserva al fallar para que otro intento pueda completar el evento', async () => {
    const error = new Error('historial no disponible');
    registrar.mockRejectedValueOnce(error);
    await expect(
      caso.execute(evento, ORIGEN_REGISTRO_COMPLETADO_M01),
    ).rejects.toBe(error);
    const [, reserva] = reservar.mock.calls[0];
    expect(liberar).toHaveBeenCalledWith(evento.id_evento_registro, reserva);
    expect(completar).not.toHaveBeenCalled();
    await expect(
      caso.execute(evento, ORIGEN_REGISTRO_COMPLETADO_M01),
    ).resolves.toEqual({ recibido: true });
    expect(completar).toHaveBeenCalledTimes(1);
  });
});
