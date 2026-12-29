import type { EventoGraduacionSimbolica } from '../../../../shared/application/contracts/graduacion-simbolica';
import {
  ORIGEN_GRADUACION_M06,
  SilenciarPorGraduacionUseCase,
} from './silenciar-por-graduacion.use-case';

const evento: EventoGraduacionSimbolica = {
  id_usuario: '00000000-0000-4000-8000-000000000001',
  id_evento_graduacion: '00000000-0000-4000-8000-000000000002',
  fecha_graduacion: '2027-01-04T14:00:00.000Z',
};

function crearCaso(marca = 'MARCADO') {
  const silencio = {
    marcar: jest.fn().mockResolvedValue(marca),
    cancelarPendientes: jest.fn().mockResolvedValue(3),
    silenciados: jest.fn(),
  };
  return {
    silencio,
    caso: new SilenciarPorGraduacionUseCase(silencio),
  };
}

describe('SilenciarPorGraduacionUseCase (RF-171)', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-04T15:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ['sin origen', undefined],
    ['con un origen ajeno', Symbol('M06:GRADUACION_SIMBOLICA')],
  ])('prohíbe la invocación %s', async (_, origen) => {
    const { caso, silencio } = crearCaso();
    await expect(caso.execute(evento, origen)).rejects.toMatchObject({
      tipo: 'PROHIBIDO',
      codigo: 'ORIGEN_GRADUACION_NO_AUTORIZADO',
    });
    expect(silencio.marcar).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<EventoGraduacionSimbolica>]>([
    ['id_usuario inválido', { id_usuario: 'x' }],
    ['id_evento_graduacion inválido', { id_evento_graduacion: 'x' }],
    ['fecha no ISO', { fecha_graduacion: 'ayer' }],
    ['fecha inexistente', { fecha_graduacion: '2027-02-30T10:00:00Z' }],
    ['fecha sin zona', { fecha_graduacion: '2027-01-04T09:00:00' }],
    ['fecha futura', { fecha_graduacion: '2027-01-04T15:00:01Z' }],
  ])('rechaza un evento con %s', async (_, cambio) => {
    const { caso, silencio } = crearCaso();
    await expect(
      caso.execute({ ...evento, ...cambio }, ORIGEN_GRADUACION_M06),
    ).rejects.toMatchObject({
      tipo: 'SOLICITUD_INVALIDA',
      codigo: 'EVENTO_GRADUACION_INVALIDO',
    });
    expect(silencio.marcar).not.toHaveBeenCalled();
  });

  it.each([
    ['NO_ENCONTRADO', 'NO_ENCONTRADO', 'USUARIO_NO_ENCONTRADO'],
    ['NO_ESTUDIANTE', 'SOLICITUD_INVALIDA', 'DESTINATARIO_GRADUACION_INVALIDO'],
    ['EVENTO_AJENO', 'CONFLICTO', 'EVENTO_GRADUACION_AJENO'],
  ])('traduce %s sin cancelar', async (marca, tipo, codigo) => {
    const { caso, silencio } = crearCaso(marca);
    await expect(
      caso.execute(evento, ORIGEN_GRADUACION_M06),
    ).rejects.toMatchObject({ tipo, codigo });
    expect(silencio.cancelarPendientes).not.toHaveBeenCalled();
  });

  it('marca el silencio antes de cancelar y devuelve las canceladas', async () => {
    const { caso, silencio } = crearCaso();
    await expect(caso.execute(evento, ORIGEN_GRADUACION_M06)).resolves.toEqual({
      silenciado: true,
      canceladas: 3,
    });
    expect(silencio.marcar).toHaveBeenCalledWith(evento);
    expect(silencio.cancelarPendientes).toHaveBeenCalledWith(evento.id_usuario);
    expect(silencio.marcar.mock.invocationCallOrder[0]).toBeLessThan(
      silencio.cancelarPendientes.mock.invocationCallOrder[0],
    );
  });
});
