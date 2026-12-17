import { unidadFlujoPrueba } from '../../support/testing/unidad-flujo.fixture';
import { EstadoFlujoConversacional } from '../../../domain/enums/estado-flujo-conversacional.enum';
import { ModalidadConversacional } from '../../../domain/enums/modalidad-conversacional-enum';
import {
  ModalidadSosRutaPropiaException,
  TipoNodoNoEncontradoException,
} from '../../../domain/exceptions';
import { VariableNoValidaException } from '../../../domain/exceptions/taxonomia.exceptions';
import { CrearFlujoSinPerfilService } from '../../services/crear-flujo-sin-perfil.service';
import { VariableNodoService } from '../../services/variable-nodo.service';
import { ids, repositorioSimulado } from '../../support/testing/arbol-fixtures';
import { CrearFlujoConversacionalUseCase } from './crear-flujo-conversacional.use-case';
import { CrearFlujoSosUseCase } from './crear-flujo-sos.use-case';

describe('CrearFlujoSosUseCase (RF-43)', () => {
  const repository = repositorioSimulado();
  const sinPerfil = new CrearFlujoSinPerfilService(repository);
  const validar = jest.fn();
  const useCase = new CrearFlujoSosUseCase(repository, sinPerfil, {
    validar,
  } as unknown as VariableNodoService);
  const tipoMensaje = { idTipoNodo: ids.tipo, nombre: 'MENSAJE' };

  beforeEach(() => {
    jest.resetAllMocks();
    repository.listarTiposNodo.mockResolvedValue([tipoMensaje]);
  });

  it('crea un borrador SOS con la siguiente versión y sin perfil clínico', async () => {
    repository.obtenerUltimaVersionSinPerfil.mockResolvedValue(2);

    const respuesta = await useCase.execute(
      { nombre: '  Protocolo SOS  ' },
      ids.actor,
    );

    expect(repository.obtenerUltimaVersionSinPerfil.mock.calls).toEqual([
      [ModalidadConversacional.SOS],
    ]);
    const [flujo, actor] = repository.guardarFlujo.mock.calls[0];
    expect(actor).toBe(ids.actor);
    expect(flujo).toMatchObject({
      nombre: 'Protocolo SOS',
      modalidad: ModalidadConversacional.SOS,
      estado: EstadoFlujoConversacional.BORRADOR,
      version: 3,
      tipoDependencia: null,
      tipoCraving: null,
      creadoPor: ids.actor,
    });
    expect(flujo.esPublicadoUnico).toBe(true);
    expect(respuesta).toMatchObject({
      modalidad: ModalidadConversacional.SOS,
      version: 3,
    });
  });

  it('la primera versión SOS es la 1', async () => {
    repository.obtenerUltimaVersionSinPerfil.mockResolvedValue(0);

    await useCase.execute({ nombre: 'Protocolo SOS' }, ids.actor);

    expect(repository.guardarFlujo.mock.calls[0][0].version).toBe(1);
  });

  it('crea el borrador con la pregunta del deseo como nodo inicial', async () => {
    repository.obtenerUltimaVersionSinPerfil.mockResolvedValue(0);

    await useCase.execute({ nombre: 'Protocolo SOS' }, ids.actor);

    const [flujo, , nodo] = repository.guardarFlujo.mock.calls[0];
    expect(nodo).toMatchObject({
      idFlujo: flujo.idFlujo,
      idTipoNodo: ids.tipo,
      nombreTipoNodo: 'MENSAJE',
      orden: 1,
      esNodoInicial: true,
      esNodoFinal: false,
      idContenido: null,
      diaUnidad: null,
      creadoPor: ids.actor,
    });
    expect(nodo?.contenido).toEqual({
      bloques: [
        {
          orden: 1,
          tipo: 'TEXTO',
          texto: 'Del 0 al 10, ¿qué tan fuerte es tu deseo de vapear ahora?',
        },
      ],
      entrada: { tipo: 'ESCALA', min: 0, max: 10, obligatorio: false },
      variable: { codigo: 'NIVEL_CRAVING' },
    });
    expect(validar).toHaveBeenCalledWith(nodo);
  });

  it('sin el tipo MENSAJE no crea nada', async () => {
    repository.obtenerUltimaVersionSinPerfil.mockResolvedValue(0);
    repository.listarTiposNodo.mockResolvedValue([]);

    await expect(
      useCase.execute({ nombre: 'Protocolo SOS' }, ids.actor),
    ).rejects.toBeInstanceOf(TipoNodoNoEncontradoException);
    expect(repository.guardarFlujo.mock.calls).toHaveLength(0);
  });

  it('con NIVEL_CRAVING no válida no crea nada', async () => {
    const error = new VariableNoValidaException({
      codigo: 'NIVEL_CRAVING',
    });
    repository.obtenerUltimaVersionSinPerfil.mockResolvedValue(0);
    validar.mockRejectedValue(error);

    await expect(
      useCase.execute({ nombre: 'Protocolo SOS' }, ids.actor),
    ).rejects.toBeInstanceOf(VariableNoValidaException);
    expect(repository.guardarFlujo.mock.calls).toHaveLength(0);
  });

  it('la creación genérica rechaza la modalidad SOS', async () => {
    const generico = new CrearFlujoConversacionalUseCase(
      repository,
      sinPerfil,
      unidadFlujoPrueba(),
    );

    await expect(
      generico.execute(
        { nombre: 'SOS', modalidad: ModalidadConversacional.SOS },
        ids.actor,
      ),
    ).rejects.toBeInstanceOf(ModalidadSosRutaPropiaException);
    expect(repository.guardarFlujo.mock.calls).toHaveLength(0);
  });
});
