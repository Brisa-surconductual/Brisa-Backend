import { ArbolConversacional } from '../../../domain/entities/flujo/arbol-conversacional.entity';
import { FlujoConversacional } from '../../../domain/entities/flujo/flujo-conversacional.entity';
import { EstadoFlujoConversacional } from '../../../domain/enums/estado-flujo-conversacional.enum';
import { ModalidadConversacional } from '../../../domain/enums/modalidad-conversacional-enum';
import {
  EstadoFlujoInvalidoException,
  FlujoConversacionalNoEncontradoException,
  VersionPersonalizadaNoClonableException,
} from '../../../domain/exceptions';
import {
  arbol,
  flujoGrupal,
  flujoPersonalizado,
  ids,
  repositorioSimulado,
} from '../../support/testing/arbol-fixtures';
import { ClonarVersionFlujoUseCase } from './clonar-version-flujo.use-case';

describe('ClonarVersionFlujoUseCase (RF-25C)', () => {
  const repository = repositorioSimulado();
  const useCase = new ClonarVersionFlujoUseCase(repository);

  beforeEach(() => {
    jest.resetAllMocks();
    repository.buscarBorradorDeUnidad.mockResolvedValue(null);
  });

  it('clona un grupal publicado como borrador con la versión siguiente', async () => {
    repository.obtenerArbol.mockResolvedValue(
      arbol(flujoGrupal(EstadoFlujoConversacional.PUBLICADO, 'unidad-1')),
    );
    repository.obtenerUltimaVersionDeUnidad.mockResolvedValue(1);

    const respuesta = await useCase.execute(ids.flujo, ids.actor);

    const [clon, origen, actor] = repository.guardarArbolClonado.mock.calls[0];
    expect(clon).toBeInstanceOf(ArbolConversacional);
    expect(clon.flujo.idFlujo).not.toBe(ids.flujo);
    expect(origen).toBe(ids.flujo);
    expect(actor).toBe(ids.actor);
    expect(respuesta).toMatchObject({
      id_flujo_origen: ids.flujo,
      nodos_copiados: 2,
      transiciones_copiadas: 2,
      flujo: {
        version: 2,
        estado: EstadoFlujoConversacional.BORRADOR,
      },
    });
  });

  it('copia cada regla de validación con identificador propio', async () => {
    repository.obtenerArbol.mockResolvedValue(
      arbol(flujoGrupal(EstadoFlujoConversacional.PUBLICADO, 'unidad-1')),
    );

    await useCase.execute(ids.flujo, ids.actor);

    const [clon] = repository.guardarArbolClonado.mock.calls[0];
    expect(clon.transiciones[0].reglaValidacion?.idReglaValidacion).not.toBe(
      ids.regla,
    );
  });

  it('numera el personalizado a partir de la última versión de su perfil', async () => {
    repository.obtenerArbol.mockResolvedValue(
      arbol(flujoPersonalizado(EstadoFlujoConversacional.ARCHIVADO, 2)),
    );
    repository.obtenerUltimaVersionPersonalizada.mockResolvedValue(7);

    const respuesta = await useCase.execute(ids.flujo, ids.actor);

    expect(respuesta.flujo.version).toBe(8);
  });

  it('numera el clon SOS después de la última versión, aunque el origen sea anterior', async () => {
    const grupal = flujoGrupal(EstadoFlujoConversacional.PUBLICADO);
    repository.obtenerArbol.mockResolvedValue(
      arbol(
        new FlujoConversacional(
          grupal.idFlujo,
          'Protocolo SOS',
          ModalidadConversacional.SOS,
          EstadoFlujoConversacional.PUBLICADO,
          1,
          ids.actor,
          grupal.fechaCreacion,
          grupal.fechaCreacion,
        ),
      ),
    );
    repository.obtenerUltimaVersionSinPerfil.mockResolvedValue(3);

    const respuesta = await useCase.execute(ids.flujo, ids.actor);

    expect(respuesta.flujo.version).toBe(4);
  });

  it('no clona un borrador', async () => {
    repository.obtenerArbol.mockResolvedValue(arbol());
    await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toBeInstanceOf(
      EstadoFlujoInvalidoException,
    );

    repository.obtenerArbol.mockResolvedValue(arbol(flujoPersonalizado()));
    await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toBeInstanceOf(
      VersionPersonalizadaNoClonableException,
    );
    expect(repository.guardarArbolClonado.mock.calls).toHaveLength(0);
  });

  it('con un borrador en la unidad no crea otra versión', async () => {
    repository.obtenerArbol.mockResolvedValue(
      arbol(flujoGrupal(EstadoFlujoConversacional.PUBLICADO, 'unidad-1')),
    );
    repository.buscarBorradorDeUnidad.mockResolvedValue(
      flujoGrupal(EstadoFlujoConversacional.BORRADOR, 'unidad-1'),
    );

    await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toMatchObject({
      codigo: 'BORRADOR_EXISTENTE_EN_UNIDAD',
      detalles: { id_flujo: ids.flujo },
    });
    expect(repository.guardarArbolClonado.mock.calls).toHaveLength(0);
  });

  it('no versiona un grupal anterior sin unidad', async () => {
    repository.obtenerArbol.mockResolvedValue(
      arbol(flujoGrupal(EstadoFlujoConversacional.PUBLICADO)),
    );

    await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toMatchObject({
      codigo: 'UNIDAD_TEMPORAL_REQUERIDA',
    });
    expect(repository.guardarArbolClonado.mock.calls).toHaveLength(0);
  });

  it('responde que el flujo no existe', async () => {
    repository.obtenerArbol.mockResolvedValue(null);

    await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toBeInstanceOf(
      FlujoConversacionalNoEncontradoException,
    );
  });
});
