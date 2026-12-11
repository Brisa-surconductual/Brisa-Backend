import { EstadoCronograma } from '../../../domain/enums/estado-cronograma.enum';
import { CronogramaRepository } from '../../../domain/repositories/cronograma.repository';
import { UnidadTemporalRepository } from '../../../domain/repositories/unidad-temporal.repository';
import { ReordenarUnidadTemporalService } from '../../service/reordenar-unidad-temporal.service';
import { ValidarSolapamientoTemporalService } from '../../service/validar-solapamiento-temporal.service';
import { CreacionUnidadTemporalUseCase } from './crear-unidad-temporal.use-case';

const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe('CreacionUnidadTemporalUseCase · fecha de activación', () => {
  const crearConReordenamiento = jest.fn();
  const useCase = new CreacionUnidadTemporalUseCase(
    {
      obtenerPorCronograma: jest.fn(() => Promise.resolve([])),
      crearConReordenamiento,
    } as unknown as UnidadTemporalRepository,
    {
      buscarPorId: jest.fn(() =>
        Promise.resolve({
          estado: EstadoCronograma.INACTIVO,
          fecha_activacion: dia('2030-01-07'),
        }),
      ),
    } as unknown as CronogramaRepository,
    new ValidarSolapamientoTemporalService(),
    new ReordenarUnidadTemporalService(),
  );
  const crear = (inicio: string, fin: string) =>
    useCase.execute({
      id_cronograma: 'crono',
      nombre: 'Semana 1',
      fecha_inicio: dia(inicio),
      fecha_fin: dia(fin),
    });

  beforeEach(() => crearConReordenamiento.mockReset());

  it.each([
    ['todo el periodo antes', '2029-12-01', '2029-12-07'],
    ['empieza antes y termina después', '2030-01-06', '2030-01-12'],
  ])('rechaza: %s', async (_caso, inicio, fin) => {
    await expect(crear(inicio, fin)).rejects.toMatchObject({
      codigo: 'UNIDAD_ANTES_DE_ACTIVACION',
    });
    expect(crearConReordenamiento).not.toHaveBeenCalled();
  });

  it('crea la unidad que empieza el día de la activación', async () => {
    await crear('2030-01-07', '2030-01-13');
    expect(crearConReordenamiento).toHaveBeenCalledTimes(1);
  });
});
