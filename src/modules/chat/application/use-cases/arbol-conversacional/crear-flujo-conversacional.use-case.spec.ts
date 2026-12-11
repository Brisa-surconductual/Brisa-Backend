import { rechazoHttp } from '../../../../../../test/support/excepciones-http';
import { BadRequestException } from '@nestjs/common';
import { EstadoFlujoConversacional } from '../../../domain/enums/estado-flujo-conversacional.enum';
import { ModalidadConversacional } from '../../../domain/enums/modalidad-conversacional-enum';
import {
  TipoCravingClinico,
  TipoDependenciaClinica,
} from '../../../domain/enums/perfil-clinico.enum';
import { PerfilClinicoArbolInvalidoException } from '../../../domain/exceptions';
import { PersistenciaArbolConversacionalException } from '../../exceptions/persistencia-arbol-conversacional.exception';
import { unidadFlujoPrueba } from '../../support/testing/unidad-flujo.fixture';
import {
  flujoGrupal,
  ids,
  repositorioSimulado,
} from '../../support/testing/arbol-fixtures';
import { CrearFlujoSinPerfilService } from '../../services/crear-flujo-sin-perfil.service';
import { CrearFlujoConversacionalUseCase } from './crear-flujo-conversacional.use-case';

describe('CrearFlujoConversacionalUseCase (RF-25 / RF-25C)', () => {
  const repository = repositorioSimulado();
  const useCase = new CrearFlujoConversacionalUseCase(
    repository,
    new CrearFlujoSinPerfilService(repository),
    unidadFlujoPrueba(),
  );

  it('crea el flujo de una unidad con la siguiente versión de esa unidad', async () => {
    repository.obtenerUltimaVersionDeUnidad.mockResolvedValue(2);

    const respuesta = await useCase.execute(
      {
        nombre: 'Semana 1',
        modalidad: ModalidadConversacional.GRUPAL,
        id_unidad_temporal: 'unidad-1',
      },
      ids.actor,
    );

    expect(respuesta).toMatchObject({
      version: 3,
      id_unidad_temporal: 'unidad-1',
    });
  });

  it('rechaza una unidad inexistente y una unidad en un flujo personalizado', async () => {
    const sinUnidad = new CrearFlujoConversacionalUseCase(
      repository,
      new CrearFlujoSinPerfilService(repository),
      unidadFlujoPrueba({ existe: false }),
    );

    await expect(
      sinUnidad.execute(
        {
          nombre: 'Semana 1',
          modalidad: ModalidadConversacional.GRUPAL,
          id_unidad_temporal: 'otra',
        },
        ids.actor,
      ),
    ).rejects.toMatchObject({ codigo: 'UNIDAD_TEMPORAL_NO_ENCONTRADA' });
    await expect(
      useCase.execute(
        {
          nombre: 'Personalizado',
          modalidad: ModalidadConversacional.PERSONALIZADA,
          tipo_dependencia: TipoDependenciaClinica.TOLERANCIA,
          tipo_craving: TipoCravingClinico.POSITIVO,
          id_unidad_temporal: 'unidad-1',
        },
        ids.actor,
      ),
    ).rejects.toMatchObject({ codigo: 'UNIDAD_SOLO_GRUPAL' });
    expect(repository.guardarFlujo.mock.calls).toHaveLength(0);
  });

  beforeEach(() => {
    jest.resetAllMocks();
    repository.buscarBorradorDeUnidad.mockResolvedValue(null);
  });

  it('crea un flujo grupal en borrador, versión 1, con el actor autenticado', async () => {
    repository.obtenerUltimaVersionDeUnidad.mockResolvedValue(0);
    const respuesta = await useCase.execute(
      {
        nombre: '  Árbol grupal  ',
        modalidad: ModalidadConversacional.GRUPAL,
        id_unidad_temporal: 'unidad-1',
      },
      ids.actor,
    );

    const [guardado, actor] = repository.guardarFlujo.mock.calls[0];
    expect(guardado).toMatchObject({
      nombre: 'Árbol grupal',
      version: 1,
      estado: EstadoFlujoConversacional.BORRADOR,
      creadoPor: ids.actor,
    });
    expect(actor).toBe(ids.actor);
    expect(respuesta.id_flujo).toBe(guardado.idFlujo);
  });

  it('asigna al personalizado la siguiente versión de su combinación', async () => {
    repository.obtenerUltimaVersionPersonalizada.mockResolvedValue(4);

    await useCase.execute(
      {
        nombre: 'Personalizado',
        modalidad: ModalidadConversacional.PERSONALIZADA,
        tipo_dependencia: TipoDependenciaClinica.TOLERANCIA,
        tipo_craving: TipoCravingClinico.NEGATIVO,
      },
      ids.actor,
    );

    expect(repository.guardarFlujo.mock.calls[0][0]).toMatchObject({
      version: 5,
      tipoDependencia: TipoDependenciaClinica.TOLERANCIA,
      tipoCraving: TipoCravingClinico.NEGATIVO,
    });
  });

  it('rechaza el perfil clínico en un flujo grupal', async () => {
    await expect(
      rechazoHttp(
        useCase.execute(
          {
            nombre: 'Grupal',
            modalidad: ModalidadConversacional.GRUPAL,
            tipo_dependencia: TipoDependenciaClinica.TOLERANCIA,
          },
          ids.actor,
        ),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.guardarFlujo.mock.calls).toHaveLength(0);
  });

  it('exige una combinación válida de perfil clínico (422)', async () => {
    await expect(
      useCase.execute(
        {
          nombre: 'Personalizado',
          modalidad: ModalidadConversacional.PERSONALIZADA,
          tipo_dependencia: 'OTRA' as TipoDependenciaClinica,
          tipo_craving: TipoCravingClinico.NEGATIVO,
        },
        ids.actor,
      ),
    ).rejects.toBeInstanceOf(PerfilClinicoArbolInvalidoException);
  });

  it('oculta el detalle de un error de persistencia', async () => {
    repository.guardarFlujo.mockRejectedValue(new Error('password failed'));

    await expect(
      useCase.execute(
        {
          nombre: 'Grupal',
          modalidad: ModalidadConversacional.GRUPAL,
          id_unidad_temporal: 'unidad-1',
        },
        ids.actor,
      ),
    ).rejects.toBeInstanceOf(PersistenciaArbolConversacionalException);
  });

  it('un flujo grupal nuevo exige su unidad temporal', async () => {
    await expect(
      useCase.execute(
        { nombre: 'Grupal', modalidad: ModalidadConversacional.GRUPAL },
        ids.actor,
      ),
    ).rejects.toMatchObject({
      codigo: 'UNIDAD_TEMPORAL_REQUERIDA',
      tipo: 'SOLICITUD_INVALIDA',
    });
    expect(repository.guardarFlujo.mock.calls).toHaveLength(0);
  });

  it('con un borrador en la unidad no crea otro y devuelve cuál es', async () => {
    repository.buscarBorradorDeUnidad.mockResolvedValue(
      flujoGrupal(EstadoFlujoConversacional.BORRADOR, 'unidad-1'),
    );

    await expect(
      useCase.execute(
        {
          nombre: 'Otro',
          modalidad: ModalidadConversacional.GRUPAL,
          id_unidad_temporal: 'unidad-1',
        },
        ids.actor,
      ),
    ).rejects.toMatchObject({
      codigo: 'BORRADOR_EXISTENTE_EN_UNIDAD',
      tipo: 'CONFLICTO',
      detalles: { id_flujo: ids.flujo },
    });
    expect(repository.buscarBorradorDeUnidad.mock.calls).toEqual([
      ['unidad-1'],
    ]);
    expect(repository.guardarFlujo.mock.calls).toHaveLength(0);
  });

  it('con solo un publicado en la unidad sí crea el borrador', async () => {
    repository.buscarBorradorDeUnidad.mockResolvedValue(null);
    repository.buscarPublicadoDeUnidad.mockResolvedValue(
      flujoGrupal(EstadoFlujoConversacional.PUBLICADO, 'unidad-1'),
    );
    repository.obtenerUltimaVersionDeUnidad.mockResolvedValue(1);

    await expect(
      useCase.execute(
        {
          nombre: 'Desde cero',
          modalidad: ModalidadConversacional.GRUPAL,
          id_unidad_temporal: 'unidad-1',
        },
        ids.actor,
      ),
    ).resolves.toMatchObject({ version: 2 });
  });
});
