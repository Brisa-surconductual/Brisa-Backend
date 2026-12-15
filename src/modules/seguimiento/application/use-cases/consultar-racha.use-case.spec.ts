import type { RachaRepository } from '../ports/racha.repository';
import { ConsultarRachaUseCase } from './consultar-racha.use-case';

describe('ConsultarRachaUseCase', () => {
  it('entrega exactamente el contrato y no recalcula', async () => {
    const leer = jest.fn().mockResolvedValue({
      racha_activa: 5,
      estado_racha: 'ACTIVA',
      maximo_historico_racha: 9,
      fecha_ultimo_consumo: '2026-11-29',
      fecha_ultima_ruptura: '2026-11-29',
      causa_ultima_ruptura: 'CONSUMO',
      estado_indicador: 'ACTUALIZADO',
      fecha_ultimo_calculo: new Date('2026-12-06T05:15:40.000Z'),
    });
    const respuesta = await new ConsultarRachaUseCase({
      leer,
    } as unknown as RachaRepository).execute('u1');
    expect(leer).toHaveBeenCalledWith('u1');
    expect(respuesta).toEqual({
      racha_activa: 5,
      estado_racha: 'ACTIVA',
      maximo_historico_racha: 9,
      fecha_ultimo_consumo: '2026-11-29',
      fecha_ultima_ruptura: '2026-11-29',
      causa_ultima_ruptura: 'CONSUMO',
      estado_indicador: 'ACTUALIZADO',
      fecha_ultimo_calculo: '2026-12-06T05:15:40.000Z',
    });
  });

  it('sin cálculo previo la fecha del último cálculo es null', async () => {
    const respuesta = await new ConsultarRachaUseCase({
      leer: jest.fn().mockResolvedValue({
        racha_activa: 0,
        estado_racha: 'SIN_RACHA',
        maximo_historico_racha: 0,
        fecha_ultimo_consumo: null,
        fecha_ultima_ruptura: null,
        causa_ultima_ruptura: null,
        estado_indicador: 'DESACTUALIZADO',
        fecha_ultimo_calculo: null,
      }),
    } as unknown as RachaRepository).execute('u1');
    expect(respuesta).toMatchObject({
      estado_indicador: 'DESACTUALIZADO',
      fecha_ultimo_calculo: null,
    });
  });
});
