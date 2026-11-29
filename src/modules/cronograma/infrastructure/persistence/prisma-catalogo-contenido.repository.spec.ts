import { PrismaService } from '../../../../../prisma/prisma.service';
import { PrismaCatalogoContenidoRepository } from './prisma-catalogo-contenido.repository';

const destino = (activo: boolean) => ({ modulos_sistema: { activo } });
const programacion = (
  id: string,
  idCronograma: string,
  estado: string,
  unidad = 'Semana 1',
) => ({
  id_contenido_cronograma: id,
  id_cronograma: idCronograma,
  unidades_temporales: { nombre_unidad: unidad },
  cronogramas: { nombre_cronograma: `Cronograma ${idCronograma}`, estado },
});

describe('Catálogo con preparación y bloqueo de edición', () => {
  const findMany = jest.fn();
  const repository = new PrismaCatalogoContenidoRepository({
    contenidos: { findMany },
  } as unknown as PrismaService);
  const registro = {
    id_contenido: 'contenido',
    nombre_contenido: 'Contenido',
    tipo_contenido: 'INFORMATIVO',
    fecha_creacion: new Date(),
    fecha_actualizacion: new Date(),
    contenidos_cronograma: [],
    recursos_contenido: [],
  };
  const listarUno = async (extra: Partial<typeof registro> | object) => {
    findMany.mockResolvedValue([{ ...registro, ...extra }]);
    const [item] = await repository.listar();
    return item;
  };

  beforeEach(() => findMany.mockReset());

  it('sin recursos: pendiente, 0 recursos y sin cronogramas', async () => {
    const item = await listarUno({});

    expect(item.recursosListos).toBe(false);
    expect(item.cantidadRecursos).toBe(0);
    expect(item.estadoCronograma).toBeNull();
    expect(item.idAsociacion).toBeNull();
    expect(item.idsCronogramasAsociados).toEqual([]);
  });

  it('un recurso sin módulo destino activo deja el contenido pendiente', async () => {
    const item = await listarUno({
      recursos_contenido: [
        { recursos_modulos_destino: [destino(true)] },
        { recursos_modulos_destino: [destino(false)] },
      ],
    });

    expect(item.recursosListos).toBe(false);
    expect(item.cantidadRecursos).toBe(2);
  });

  it('un recurso sin ningún módulo destino deja el contenido pendiente', async () => {
    const item = await listarUno({
      recursos_contenido: [{ recursos_modulos_destino: [] }],
    });

    expect(item.recursosListos).toBe(false);
  });

  it('todos los recursos con un módulo activo: listo para programar', async () => {
    const item = await listarUno({
      recursos_contenido: [
        { recursos_modulos_destino: [destino(false), destino(true)] },
        { recursos_modulos_destino: [destino(true)] },
      ],
    });

    expect(item.recursosListos).toBe(true);
    expect(item.cantidadRecursos).toBe(2);
  });

  it('varios cronogramas: lista todos y conserva la programación más antigua', async () => {
    const item = await listarUno({
      contenidos_cronograma: [
        programacion('antigua', 'cron-a', 'ACTIVO', 'Semana 2'),
        programacion('reciente', 'cron-b', 'INACTIVO'),
      ],
    });

    expect(item.idsCronogramasAsociados).toEqual(['cron-a', 'cron-b']);
    expect(item.idAsociacion).toBe('antigua');
    expect(item.estadoCronograma).toBe('ACTIVO');
    expect(item.nombreUnidadTemporal).toBe('Semana 2');
    expect(item.nombreCronograma).toBe('Cronograma cron-a');
  });

  it('una sola consulta con relaciones y la más antigua primero (sin N+1)', async () => {
    findMany.mockResolvedValue([
      registro,
      { ...registro, id_contenido: 'otro' },
    ]);

    await repository.listar();

    expect(findMany).toHaveBeenCalledTimes(1);
    const [argumentos] = findMany.mock.calls[0] as [
      {
        include: {
          contenidos_cronograma: { orderBy: unknown };
          recursos_contenido: unknown;
        };
      },
    ];
    expect(argumentos.include.contenidos_cronograma.orderBy).toEqual([
      { fecha_creacion: 'asc' },
      { id_contenido_cronograma: 'asc' },
    ]);
    expect(argumentos.include.recursos_contenido).toBeDefined();
  });
});
