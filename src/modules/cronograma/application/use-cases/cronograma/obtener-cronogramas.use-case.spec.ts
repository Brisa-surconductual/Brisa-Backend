import { Cronograma } from '../../../domain/entities/cronograma.entity';
import { EstadoCronograma } from '../../../domain/enums/estado-cronograma.enum';
import { CronogramaRepository } from '../../../domain/repositories/cronograma.repository';
import { ObtenerCronogramasUseCase } from './obtener-cronogrmas.use-case';

const fecha = new Date('2026-12-01T00:00:00.000Z');
const cronograma = (id: string, esBase = false) =>
  new Cronograma(
    id,
    `Cronograma ${id}`,
    EstadoCronograma.ACTIVO,
    esBase,
    null,
    fecha,
    fecha,
  );

describe('ObtenerCronogramasUseCase (CA-B2-2)', () => {
  it('indica el base, los libres y la cohorte dueña de cada cronograma', async () => {
    const repositorio = {
      obtenerCronogramas: jest
        .fn()
        .mockResolvedValue([
          cronograma('base', true),
          cronograma('libre'),
          cronograma('ocupado'),
        ]),
      obtenerRangosPlantilla: jest
        .fn()
        .mockResolvedValue(
          new Map([['libre', { inicio: '2027-01-01', fin: '2027-01-29' }]]),
        ),
    };
    const cohortes = {
      obtenerPorCronogramas: jest
        .fn()
        .mockResolvedValue(
          new Map([
            ['ocupado', { idCohorte: 'c-1', nombreCohorte: 'Cohorte 2027-I' }],
          ]),
        ),
    };
    const useCase = new ObtenerCronogramasUseCase(
      repositorio as unknown as CronogramaRepository,
      cohortes,
    );

    const resultado = await useCase.execute();

    expect(cohortes.obtenerPorCronogramas).toHaveBeenCalledWith([
      'base',
      'libre',
      'ocupado',
    ]);
    expect(
      resultado.map(
        ({ idCronograma, esBase, cohorte, inicioPlantilla, finPlantilla }) => ({
          idCronograma,
          esBase,
          cohorte,
          inicioPlantilla,
          finPlantilla,
        }),
      ),
    ).toEqual([
      {
        idCronograma: 'base',
        esBase: true,
        cohorte: null,
        inicioPlantilla: null,
        finPlantilla: null,
      },
      {
        idCronograma: 'libre',
        esBase: false,
        cohorte: null,
        inicioPlantilla: '2027-01-01',
        finPlantilla: '2027-01-29',
      },
      {
        idCronograma: 'ocupado',
        esBase: false,
        cohorte: { idCohorte: 'c-1', nombreCohorte: 'Cohorte 2027-I' },
        inicioPlantilla: null,
        finPlantilla: null,
      },
    ]);
  });
});
