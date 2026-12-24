import type { UnidadesConHistoriaPort } from '../../../../cronograma/application/ports/unidades-con-historia.port';
import { FaseNarrativa } from '../../../domain/enums/fase-narrativa.enum';
import {
  CapituloBloqueadoException,
  CapituloEnUsoException,
  CapituloNoEncontradoException,
  OrdenDeFaseIncompletoException,
  SinUnidadesConHistoriaException,
} from '../../../domain/exceptions/estructura-narrativa.exceptions';
import { GamificacionNoDisponibleException } from '../../../domain/repositories/gamificacion-no-disponible.exception';
import type {
  CapituloConUso,
  CapituloRepository,
} from '../../../domain/repositories/capitulo.repository';
import { EstadoEstructuraService } from '../../services/estado-estructura.service';
import { ActualizarCapituloUseCase } from './actualizar-capitulo.use-case';
import { CrearCapituloUseCase } from './crear-capitulo.use-case';
import { EliminarCapituloUseCase } from './eliminar-capitulo.use-case';
import { ListarCapitulosUseCase } from './listar-capitulos.use-case';
import { ReordenarFaseUseCase } from './reordenar-fase.use-case';

const capitulo = (
  id: string,
  orden: number,
  uso: Partial<CapituloConUso> = {},
): CapituloConUso => ({
  idCapitulo: id,
  fase: FaseNarrativa.INICIO,
  ordenCapitulo: orden,
  completado: false,
  idsCronograma: [],
  ...uso,
});

describe('Casos de uso de capítulos (RF-105)', () => {
  const repo = {
    listar: jest.fn(),
    buscar: jest.fn(),
    crear: jest.fn(),
    actualizar: jest.fn(),
    eliminar: jest.fn(),
    reordenar: jest.fn(),
  };
  const unidades = {
    existeUnidadConHistoria: jest.fn(),
    cronogramasActivos: jest.fn(),
  };
  const capitulos = repo as unknown as CapituloRepository;
  const cronograma = unidades as UnidadesConHistoriaPort;
  const estados = new EstadoEstructuraService(cronograma);

  beforeEach(() => {
    jest.resetAllMocks();
    unidades.existeUnidadConHistoria.mockResolvedValue(true);
    unidades.cronogramasActivos.mockImplementation((ids: string[]) =>
      Promise.resolve(ids.filter((id) => id === 'activo')),
    );
  });

  describe('crear', () => {
    const crear = () =>
      new CrearCapituloUseCase(capitulos, cronograma).execute({
        fase: FaseNarrativa.INICIO,
        ordenCapitulo: 1,
      });

    it('crea un capítulo definido', async () => {
      repo.crear.mockResolvedValue(capitulo('a', 1));

      await expect(crear()).resolves.toEqual({
        id_capitulo: 'a',
        id_fase: 'INICIO',
        orden_capitulo: 1,
        estado_estructura: 'DEFINIDO',
      });
    });

    it('sin unidades con historia no crea (422)', async () => {
      unidades.existeUnidadConHistoria.mockResolvedValue(false);

      await expect(crear()).rejects.toBeInstanceOf(
        SinUnidadesConHistoriaException,
      );
      expect(repo.crear).not.toHaveBeenCalled();
    });
  });

  it('lista siempre las tres fases con el estado de cada capítulo', async () => {
    repo.listar.mockResolvedValue([
      capitulo('a', 1, { completado: true }),
      capitulo('b', 2, { idsCronograma: ['activo'] }),
      capitulo('c', 3, { idsCronograma: ['borrador'] }),
    ]);

    const salida = await new ListarCapitulosUseCase(
      capitulos,
      estados,
    ).execute();

    expect(salida.fases.map((f) => f.id_fase)).toEqual([
      'INICIO',
      'DESARROLLO',
      'CIERRE',
    ]);
    expect(salida.fases[0].capitulos.map((c) => c.estado_estructura)).toEqual([
      'EN_USO',
      'BLOQUEADO_PARA_EDICION',
      'DEFINIDO',
    ]);
    expect(salida.fases[2].capitulos).toEqual([]);
  });

  it('si M-04 no responde, M-06 queda en modo degradado (503)', async () => {
    unidades.existeUnidadConHistoria.mockRejectedValue(new Error('caída'));
    unidades.cronogramasActivos.mockRejectedValue(new Error('caída'));

    await expect(
      new CrearCapituloUseCase(capitulos, cronograma).execute({
        fase: FaseNarrativa.INICIO,
        ordenCapitulo: 1,
      }),
    ).rejects.toBeInstanceOf(GamificacionNoDisponibleException);
    await expect(estados.describir([capitulo('a', 1)])).rejects.toBeInstanceOf(
      GamificacionNoDisponibleException,
    );
  });

  describe.each([
    [
      'actualizar',
      () =>
        new ActualizarCapituloUseCase(capitulos, estados).execute('a', {
          ordenCapitulo: 2,
        }),
      repo.actualizar,
    ],
    [
      'eliminar',
      () => new EliminarCapituloUseCase(capitulos, estados).execute('a'),
      repo.eliminar,
    ],
  ])('%s', (_nombre, ejecutar, escritura) => {
    it('404 si no existe', async () => {
      repo.buscar.mockResolvedValue(null);
      await expect(ejecutar()).rejects.toBeInstanceOf(
        CapituloNoEncontradoException,
      );
    });

    it.each([
      [{ completado: true }, CapituloEnUsoException],
      [{ idsCronograma: ['activo'] }, CapituloBloqueadoException],
    ])('409 con %o', async (uso, error) => {
      repo.buscar.mockResolvedValue(capitulo('a', 1, uso));

      await expect(ejecutar()).rejects.toBeInstanceOf(error);
      expect(escritura).not.toHaveBeenCalled();
    });

    it('escribe si su cronograma no está publicado', async () => {
      repo.buscar.mockResolvedValue(
        capitulo('a', 1, { idsCronograma: ['borrador'] }),
      );
      repo.actualizar.mockResolvedValue(capitulo('a', 2));

      await ejecutar();

      expect(escritura).toHaveBeenCalled();
    });
  });

  describe('reordenar una fase', () => {
    const reordenar = (ids: string[]) =>
      new ReordenarFaseUseCase(capitulos, estados).execute(
        FaseNarrativa.INICIO,
        ids,
      );

    it('guarda el orden completo recibido', async () => {
      repo.listar.mockResolvedValue([capitulo('a', 1), capitulo('b', 2)]);

      await reordenar(['b', 'a']);

      expect(repo.reordenar).toHaveBeenCalledWith(FaseNarrativa.INICIO, [
        { idCapitulo: 'b', ordenCapitulo: 1 },
        { idCapitulo: 'a', ordenCapitulo: 2 },
      ]);
    });

    it('con huecos reparte los números que ya había y no mueve al intocable', async () => {
      repo.listar.mockResolvedValue([
        capitulo('a', 1),
        capitulo('b', 3, { completado: true }),
        capitulo('c', 4),
        capitulo('d', 7),
      ]);

      await reordenar(['a', 'b', 'd', 'c']);

      expect(repo.reordenar).toHaveBeenCalledWith(FaseNarrativa.INICIO, [
        { idCapitulo: 'd', ordenCapitulo: 4 },
        { idCapitulo: 'c', ordenCapitulo: 7 },
      ]);
    });

    it('acepta identificadores en mayúsculas', async () => {
      repo.listar.mockResolvedValue([capitulo('a', 1), capitulo('b', 2)]);

      await reordenar(['B', 'A']);

      expect(repo.reordenar).toHaveBeenCalled();
    });

    it.each([[['a']], [['a', 'a']], [['a', 'x']], [['a', 'b', 'x']]])(
      '422 si la lista %j no es la fase completa',
      async (ids) => {
        repo.listar.mockResolvedValue([capitulo('a', 1), capitulo('b', 2)]);

        await expect(reordenar(ids)).rejects.toBeInstanceOf(
          OrdenDeFaseIncompletoException,
        );
        expect(repo.reordenar).not.toHaveBeenCalled();
      },
    );

    it('409 solo si cambia de puesto un capítulo que no se puede tocar', async () => {
      repo.listar.mockResolvedValue([
        capitulo('a', 1, { completado: true }),
        capitulo('b', 2),
        capitulo('c', 3),
      ]);

      await expect(reordenar(['b', 'a', 'c'])).rejects.toBeInstanceOf(
        CapituloEnUsoException,
      );
      await reordenar(['a', 'c', 'b']);
      expect(repo.reordenar).toHaveBeenCalledTimes(1);
    });
  });
});
