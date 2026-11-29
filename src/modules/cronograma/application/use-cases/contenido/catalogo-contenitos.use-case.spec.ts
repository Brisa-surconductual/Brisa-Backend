import { CatologoContenitosUseCase } from './catalogo-contenitos.use-case';
import {
  CatalogoContenidoRepository,
  EstadoCatalogoContenido,
} from '../../../domain/repositories/catalogo-contenido.repository';
import { Contenido } from '../../../domain/entities/contenido.entity';
import { TipoContenido } from '../../../domain/enums/tipo-contenido.enum';

const creado = new Date('2026-10-01T00:00:00.000Z');
const contenido = {
  id_contenido: 'contenido-1',
  nombre_contenido: 'Manejo del estrés',
  tipo_contenido: TipoContenido.INFORMATIVO,
  fecha_creacion: creado,
} as unknown as Contenido;

const entrada = (
  extra: Partial<EstadoCatalogoContenido> = {},
): EstadoCatalogoContenido => ({
  contenido,
  idAsociacion: null,
  estadoCronograma: null,
  nombreUnidadTemporal: null,
  nombreCronograma: null,
  idsCronogramasAsociados: [],
  cantidadRecursos: 0,
  recursosListos: false,
  ...extra,
});

describe('CatologoContenitosUseCase · contrato del catálogo', () => {
  const listar = jest.fn();
  const repositorio: CatalogoContenidoRepository = { listar };
  const useCase = new CatologoContenitosUseCase(repositorio);

  beforeEach(() => listar.mockReset());

  it('usa el repositorio especializado en una sola llamada', async () => {
    listar.mockResolvedValue([entrada(), entrada()]);

    await expect(useCase.execute()).resolves.toHaveLength(2);
    expect(listar).toHaveBeenCalledTimes(1);
  });

  it('conserva los campos anteriores y añade preparación y cronogramas', async () => {
    listar.mockResolvedValue([
      entrada({
        idAsociacion: 'asociacion-1',
        estadoCronograma: 'INACTIVO',
        nombreUnidadTemporal: 'Semana 1',
        nombreCronograma: 'Cronograma base',
        idsCronogramasAsociados: ['cron-a', 'cron-b'],
        cantidadRecursos: 2,
        recursosListos: true,
      }),
    ]);

    const [dto] = await useCase.execute();

    expect({ ...dto }).toEqual({
      idContenido: 'contenido-1',
      idAsociasionUnidadTemporalContenido: 'asociacion-1',
      asociado: true,
      nombre: 'Manejo del estrés',
      tipoContenido: TipoContenido.INFORMATIVO,
      fechaCreacionContenido: creado,
      nombreUnidadTemporal: 'Semana 1',
      nombreUnidadPadreCronograma: 'Cronograma base',
      estadoCronograma: 'INACTIVO',
      listoParaProgramar: true,
      cantidadRecursos: 2,
      idsCronogramasAsociados: ['cron-a', 'cron-b'],
    });
  });

  it('sin programaciones: asociado false y campos de cronograma nulos', async () => {
    listar.mockResolvedValue([entrada()]);

    const [dto] = await useCase.execute();

    expect(dto).toMatchObject({
      asociado: false,
      idAsociasionUnidadTemporalContenido: null,
      nombreUnidadTemporal: null,
      nombreUnidadPadreCronograma: null,
      estadoCronograma: null,
      listoParaProgramar: false,
      cantidadRecursos: 0,
      idsCronogramasAsociados: [],
    });
  });

  it('propaga el error del repositorio sin devolver un catálogo parcial', async () => {
    const fallo = new Error('conexión perdida');
    listar.mockRejectedValue(fallo);

    await expect(useCase.execute()).rejects.toBe(fallo);
  });
});
