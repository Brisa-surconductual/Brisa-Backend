import { Logger } from '@nestjs/common';
import { BloqueoSosService } from './bloqueo-sos.service';

const ID_USUARIO = '00000000-0000-4000-8000-000000000001';

function crearServicio() {
  const chat = {
    consultar: jest.fn().mockResolvedValue({
      en_curso: true,
      iniciada_en: '2027-01-04T14:30:00.000Z',
    }),
    consultarExcluyendoActivacion: jest.fn(),
  };
  const parametros = { maximoBloqueoSos: jest.fn().mockResolvedValue(60) };
  return {
    chat,
    parametros,
    servicio: new BloqueoSosService(chat, parametros as never),
  };
}

describe('BloqueoSosService (RF-161)', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-04T15:00:00Z'));
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('sin SOS en curso no bloquea ni consulta parámetros', async () => {
    const { servicio, chat, parametros } = crearServicio();
    chat.consultar.mockResolvedValue({ en_curso: false, iniciada_en: null });
    await expect(servicio.bloqueado(ID_USUARIO)).resolves.toBe(false);
    expect(chat.consultar).toHaveBeenCalledWith({ id_usuario: ID_USUARIO });
    expect(parametros.maximoBloqueoSos).not.toHaveBeenCalled();
  });

  it('bloquea con un SOS activo', async () => {
    const { servicio } = crearServicio();
    await expect(servicio.bloqueado(ID_USUARIO)).resolves.toBe(true);
  });

  it('levanta el bloqueo al cumplirse el máximo configurado', async () => {
    const { servicio, parametros } = crearServicio();
    parametros.maximoBloqueoSos.mockResolvedValue(30);
    await expect(servicio.bloqueado(ID_USUARIO)).resolves.toBe(false);
  });

  it.each(['chat', 'parametros'])(
    'bloquea si falla la consulta de %s',
    async (origen) => {
      const { servicio, chat, parametros } = crearServicio();
      const consulta =
        origen === 'chat' ? chat.consultar : parametros.maximoBloqueoSos;
      consulta.mockRejectedValue(new Error('no disponible'));
      await expect(servicio.bloqueado(ID_USUARIO)).resolves.toBe(true);
    },
  );
});
