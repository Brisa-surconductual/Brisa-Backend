import { unidadFlujoPrueba } from '../../support/testing/unidad-flujo.fixture';
import {
  variableNodoServicePrueba,
  variablesSeed,
} from '../../support/testing/taxonomia-variables.fixture';
import { ArbolConversacional } from '../../../domain/entities/flujo/arbol-conversacional.entity';
import { construirReglaPorDefecto } from '../../../domain/policies/regla-por-tipo-entrada';
import { NodoConversacional } from '../../../domain/entities/flujo/nodo-conversacional.entity';
import { TransicionConversacional } from '../../../domain/entities/flujo/transicion-conversacional.entity';
import { ReglaValidacion } from '../../../domain/entities/reglas-validacion/reglas-validacion.entity';
import { FlujoConversacional } from '../../../domain/entities/flujo/flujo-conversacional.entity';
import { EstadoFlujoConversacional } from '../../../domain/enums/estado-flujo-conversacional.enum';
import { ModalidadConversacional } from '../../../domain/enums/modalidad-conversacional-enum';
import {
  DimensionPerfilClinico as Dimension,
  TipoCravingClinico,
  TipoDependenciaClinica,
} from '../../../domain/enums/perfil-clinico.enum';
import { OperadorCondicion } from '../../../domain/enums/operador-condicional.enum';
import { TipoDatoValidacion } from '../../../domain/enums/tipo-dato-validacion-enum';
import {
  CoberturaTransicionesIncompletaException,
  EstadoFlujoInvalidoException,
  FlujoConversacionalNoEncontradoException,
  FlujoSosInvalidoException,
  FlujoPersonalizadoArchivadoException,
  GrafoInvalidoException,
  NodoCapturaPerfilInvalidoException,
} from '../../../domain/exceptions';
import {
  arbol,
  flujoGrupal,
  flujoPersonalizado,
  ids,
  nodo,
  repositorioSimulado,
} from '../../support/testing/arbol-fixtures';
import { PublicarFlujoUseCase } from './publicar-flujo.use-case';

const idNodoDependencia = '00000000-0000-4000-8000-000000000019';
const idNodoCraving = '00000000-0000-4000-8000-000000000020';
const fecha = new Date('2026-10-01T12:00:00.000Z');

const DOMINIO: Record<Dimension, string[]> = {
  [Dimension.TIPO_DEPENDENCIA]: [
    TipoDependenciaClinica.ABSTINENCIA_FISICA,
    TipoDependenciaClinica.TOLERANCIA,
  ],
  [Dimension.TIPO_CRAVING]: [
    TipoCravingClinico.POSITIVO,
    TipoCravingClinico.NEGATIVO,
  ],
};

function nodoCaptura(
  idNodo: string,
  dimension: Dimension,
  opciones: string[] = DOMINIO[dimension],
): NodoConversacional {
  return new NodoConversacional(
    idNodo,
    ids.flujo,
    ids.tipo,
    'PREGUNTA',
    {
      texto: 'Pregunta clínica',
      capturaPerfil: { dimension },
      entrada: {
        tipo: 'SELECCION_UNICA',
        opciones: opciones.map((valor) => ({ valor, etiqueta: valor })),
      },
    },
    false,
    2,
    null,
    ids.actor,
    fecha,
    fecha,
  );
}

/** RF-25: el nodo B de las fábricas pasa a ser el nodo final (sin respuesta). */
function nodoFinal(base: NodoConversacional): NodoConversacional {
  return new NodoConversacional(
    base.idNodo,
    base.idFlujo,
    base.idTipoNodo,
    base.nombreTipoNodo,
    { texto: 'Has terminado.' },
    false,
    base.orden,
    null,
    base.creadoPor,
    base.fechaCreacion,
    base.fechaActualizacion,
    true,
  );
}

function conFinal(arbolBase: ArbolConversacional): ArbolConversacional {
  return new ArbolConversacional(
    arbolBase.flujo,
    arbolBase.nodos.map((n) => (n.idNodo === ids.nodoB ? nodoFinal(n) : n)),
    arbolBase.transiciones,
  );
}

/** Una transición por valor esperado, todas hacia `destino`. */
function salidas(
  origen: string,
  destino: string,
  valores: string[],
): TransicionConversacional[] {
  return valores.map(
    (valor, i) =>
      new TransicionConversacional(
        `${origen}-${destino}-${valor}`,
        ids.flujo,
        origen,
        destino,
        i + 1,
        new ReglaValidacion(
          `regla-${origen}-${valor}`,
          TipoDatoValidacion.TEXTO,
          true,
          null,
          null,
          null,
          [],
          'Selecciona una opción.',
          OperadorCondicion.IGUALDAD,
          { valor },
        ),
        fecha,
      ),
  );
}

/** Árbol grupal válido también en RF-25: A (inicial) → captura x2 → B. */
function arbolGrupalConPerfil(
  dependencia = nodoCaptura(idNodoDependencia, Dimension.TIPO_DEPENDENCIA),
  craving = nodoCaptura(idNodoCraving, Dimension.TIPO_CRAVING),
): ArbolConversacional {
  const valores = (n: NodoConversacional) =>
    (n.contenido.entrada as { opciones: { valor: string }[] }).opciones.map(
      (o) => o.valor,
    );
  return new ArbolConversacional(
    flujoGrupal(),
    [nodo(ids.nodoA), dependencia, craving, nodoFinal(nodo(ids.nodoB))],
    [
      ...salidas(ids.nodoA, dependencia.idNodo, ['si', 'no']),
      ...salidas(dependencia.idNodo, craving.idNodo, valores(dependencia)),
      ...salidas(craving.idNodo, ids.nodoB, valores(craving)),
    ],
  );
}

/** El árbol grupal, en una unidad temporal y con todos sus nodos en el día 1. */
function enUnidad(base: ArbolConversacional): ArbolConversacional {
  const { flujo } = base;
  if (flujo.modalidad !== ModalidadConversacional.GRUPAL) return base;
  return new ArbolConversacional(
    new FlujoConversacional(
      flujo.idFlujo,
      flujo.nombre,
      flujo.modalidad,
      flujo.estado,
      flujo.version,
      flujo.creadoPor,
      flujo.fechaCreacion,
      flujo.fechaPublicacion,
      null,
      null,
      flujo.fechaArchivado,
      'unidad-1',
    ),
    base.nodos.map((n) => n.actualizar({ diaUnidad: 1 })),
    base.transiciones,
  );
}

describe('PublicarFlujoUseCase (RF-25 / RF-25C)', () => {
  const repository = repositorioSimulado();
  const useCase = new PublicarFlujoUseCase(
    repository,
    variableNodoServicePrueba(),
    unidadFlujoPrueba(),
  );

  beforeEach(() => {
    jest.resetAllMocks();
    repository.buscarPublicadoDeUnidad.mockResolvedValue(null);
    repository.buscarPublicadoPersonalizado.mockResolvedValue(null);
  });

  const cargarArbol = (arbolGuardado: ArbolConversacional | null) =>
    repository.obtenerArbol.mockResolvedValue(
      arbolGuardado === null ? null : enUnidad(arbolGuardado),
    );

  it('publica un flujo grupal válido', async () => {
    cargarArbol(arbolGrupalConPerfil());

    const respuesta = await useCase.execute(ids.flujo, ids.actor);

    const [[guardado], actor] = repository.guardarFlujos.mock.calls[0];
    expect(guardado.estado).toBe(EstadoFlujoConversacional.PUBLICADO);
    expect(actor).toBe(ids.actor);
    expect(respuesta).toMatchObject({
      id_flujo: ids.flujo,
      estado: EstadoFlujoConversacional.PUBLICADO,
      id_unidad_temporal: 'unidad-1',
    });
    expect(respuesta.fecha_publicacion).toBeInstanceOf(Date);
  });

  it('archiva el publicado anterior de la misma unidad', async () => {
    cargarArbol(arbolGrupalConPerfil());
    const anterior = new FlujoConversacional(
      ids.otroFlujo,
      'Anterior',
      ModalidadConversacional.GRUPAL,
      EstadoFlujoConversacional.PUBLICADO,
      1,
      ids.actor,
      fecha,
      fecha,
      null,
      null,
      null,
      'unidad-1',
    );
    repository.buscarPublicadoDeUnidad.mockResolvedValue(anterior);

    await useCase.execute(ids.flujo, ids.actor);

    expect(repository.buscarPublicadoDeUnidad).toHaveBeenCalledWith('unidad-1');
    expect(
      repository.guardarFlujos.mock.calls[0][0].map((f) => [
        f.idFlujo,
        f.estado,
        f.idUnidadTemporal,
      ]),
    ).toEqual([
      [ids.otroFlujo, EstadoFlujoConversacional.ARCHIVADO, 'unidad-1'],
      [ids.flujo, EstadoFlujoConversacional.PUBLICADO, 'unidad-1'],
    ]);
  });

  it('no publica un flujo grupal sin unidad temporal', async () => {
    repository.obtenerArbol.mockResolvedValue(arbolGrupalConPerfil());

    await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toMatchObject({
      codigo: 'FLUJO_SIN_UNIDAD',
    });
    expect(repository.guardarFlujos).not.toHaveBeenCalled();
  });

  it('solo la primera unidad debe capturar el perfil clínico', async () => {
    cargarArbol(conFinal(arbol()));
    const segundaUnidad = new PublicarFlujoUseCase(
      repository,
      variableNodoServicePrueba(),
      unidadFlujoPrueba({ esPrimera: false }),
    );

    await segundaUnidad.execute(ids.flujo, ids.actor);

    expect(repository.guardarFlujos).toHaveBeenCalledTimes(1);
  });

  it('señala días faltantes o fuera de rango, retrocesos y contenidos ajenos a la unidad', async () => {
    const base = enUnidad(arbolGrupalConPerfil());
    const cambios = [
      { diaUnidad: 3 },
      { diaUnidad: 2 },
      { diaUnidad: 8 },
      { diaUnidad: null, idContenido: 'ajeno' },
    ];
    repository.obtenerArbol.mockResolvedValue(
      new ArbolConversacional(
        base.flujo,
        base.nodos.map((n, i) => n.actualizar(cambios[i])),
        base.transiciones,
      ),
    );

    const error = (await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e)) as { codigo: string; detalles: unknown };

    expect(error.codigo).toBe('FLUJO_NO_AJUSTADO_A_UNIDAD');
    expect(error.detalles).toMatchObject({
      dias_unidad: 7,
      nodos_sin_dia: [{ id_nodo: ids.nodoB }],
      nodos_fuera_de_rango: [{ id_nodo: idNodoCraving, dia_unidad: 8 }],
      transiciones_a_dia_anterior: [
        { origen: { dia_unidad: 3 }, destino: { dia_unidad: 2 } },
        { origen: { dia_unidad: 3 }, destino: { dia_unidad: 2 } },
      ],
      nodos_con_contenido_no_permitido: [{ id_nodo: ids.nodoB }],
    });
    expect(repository.guardarFlujos).not.toHaveBeenCalled();
  });

  it('no publica un árbol grupal sin ningún nodo de captura de perfil clínico', async () => {
    cargarArbol(conFinal(arbol()));

    const error = await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(NodoCapturaPerfilInvalidoException);
    expect(
      (error as NodoCapturaPerfilInvalidoException).detalles,
    ).toMatchObject({
      dimensiones_ausentes: [
        Dimension.TIPO_DEPENDENCIA,
        Dimension.TIPO_CRAVING,
      ],
    });
    expect(repository.guardarFlujo).not.toHaveBeenCalled();
  });

  it('no publica un árbol grupal con una dimensión duplicada', async () => {
    cargarArbol(
      arbolGrupalConPerfil(
        nodoCaptura(idNodoDependencia, Dimension.TIPO_DEPENDENCIA),
        nodoCaptura(idNodoCraving, Dimension.TIPO_DEPENDENCIA),
      ),
    );

    const error = await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(NodoCapturaPerfilInvalidoException);
    expect(
      (error as NodoCapturaPerfilInvalidoException).detalles,
    ).toMatchObject({
      dimensiones_ausentes: [Dimension.TIPO_CRAVING],
      dimensiones_duplicadas: [Dimension.TIPO_DEPENDENCIA],
    });
    expect(repository.guardarFlujo).not.toHaveBeenCalled();
  });

  it('no publica un árbol grupal cuyo nodo de captura no ofrece las opciones del dominio clínico', async () => {
    cargarArbol(
      arbolGrupalConPerfil(
        nodoCaptura(idNodoDependencia, Dimension.TIPO_DEPENDENCIA, [
          'OTRO_VALOR',
        ]),
      ),
    );

    const error = await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(NodoCapturaPerfilInvalidoException);
    expect(
      (error as NodoCapturaPerfilInvalidoException).detalles,
    ).toMatchObject({
      dimensiones_ausentes: [],
      dimensiones_duplicadas: [],
      dimensiones_valores_invalidos: [Dimension.TIPO_DEPENDENCIA],
    });
    expect(repository.guardarFlujo).not.toHaveBeenCalled();
  });

  it('no publica si una opción de selección única no tiene transición', async () => {
    const completo = arbolGrupalConPerfil();
    cargarArbol(
      new ArbolConversacional(
        completo.flujo,
        completo.nodos,
        completo.transiciones.filter(
          (t) => t.idTransicion !== `${ids.nodoA}-${idNodoDependencia}-no`,
        ),
      ),
    );

    const error = await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(CoberturaTransicionesIncompletaException);
    expect(
      (error as CoberturaTransicionesIncompletaException).detalles,
    ).toMatchObject({
      nodos_sin_cobertura: [
        expect.objectContaining({
          id_nodo: ids.nodoA,
          valores_faltantes: ['no'],
        }),
      ],
    });
    expect(repository.guardarFlujo).not.toHaveBeenCalled();
  });

  it('archiva el publicado anterior del perfil y publica el nuevo en una sola operación', async () => {
    cargarArbol(conFinal(arbol(flujoPersonalizado())));
    repository.buscarPublicadoPersonalizado.mockResolvedValue(
      flujoPersonalizado(EstadoFlujoConversacional.PUBLICADO, 1, ids.otroFlujo),
    );

    await useCase.execute(ids.flujo, ids.actor);

    const [guardados] = repository.guardarFlujos.mock.calls[0];
    expect(guardados.map((flujo) => [flujo.idFlujo, flujo.estado])).toEqual([
      [ids.otroFlujo, EstadoFlujoConversacional.ARCHIVADO],
      [ids.flujo, EstadoFlujoConversacional.PUBLICADO],
    ]);
  });

  it('no publica directamente un personalizado archivado (RF-25C)', async () => {
    cargarArbol(arbol(flujoPersonalizado(EstadoFlujoConversacional.ARCHIVADO)));

    await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toBeInstanceOf(
      FlujoPersonalizadoArchivadoException,
    );
  });

  it('solo publica borradores', async () => {
    cargarArbol(arbol(flujoGrupal(EstadoFlujoConversacional.PUBLICADO)));

    await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toBeInstanceOf(
      EstadoFlujoInvalidoException,
    );
  });

  it('informa el detalle del grafo inválido y no modifica nada', async () => {
    cargarArbol(
      new ArbolConversacional(
        flujoGrupal(),
        [nodo(ids.nodoA), nodo(ids.nodoB)],
        [],
      ),
    );

    const error = await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GrafoInvalidoException);
    expect(repository.guardarFlujo).not.toHaveBeenCalled();
    expect(repository.guardarFlujos).not.toHaveBeenCalled();
  });

  it('identifica el nodo huérfano por orden y texto, no solo por id', async () => {
    cargarArbol(
      new ArbolConversacional(
        flujoGrupal(),
        [nodo(ids.nodoA), nodo(ids.nodoB)],
        [],
      ),
    );

    const error = (await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e)) as GrafoInvalidoException;

    // nodoA es inicial por defecto en la fábrica de prueba; sin transiciones,
    // nodoB queda huérfano (inalcanzable) y nodoA no lo está.
    expect(error.detalles).toMatchObject({ sin_nodo_inicial: false });
    const detalles = error.detalles as {
      nodos_huerfanos: {
        id_nodo: string;
        orden: number | null;
        texto: string;
      }[];
    };
    expect(detalles.nodos_huerfanos).toEqual([
      { id_nodo: ids.nodoB, orden: 1, texto: 'Hola' },
    ]);
  });

  it('responde que el flujo no existe', async () => {
    cargarArbol(null);

    await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toBeInstanceOf(
      FlujoConversacionalNoEncontradoException,
    );
  });

  it('no publica sin nodo final (RF-25)', async () => {
    cargarArbol(arbol(flujoPersonalizado()));

    const error = (await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e)) as GrafoInvalidoException;

    expect(error).toBeInstanceOf(GrafoInvalidoException);
    expect(error.detalles).toMatchObject({ sin_nodo_final: true });
    expect(repository.guardarFlujos).not.toHaveBeenCalled();
  });

  it('publica capturando el perfil por ramas con valor fijo (RF-25 / RF-27B)', async () => {
    const captura = (
      id: string,
      dimension: Dimension,
      valor: string,
      orden: number,
    ) =>
      new NodoConversacional(
        id,
        ids.flujo,
        ids.tipo,
        'MENSAJE',
        { texto: valor, capturaPerfil: { dimension, valor } },
        false,
        orden,
        null,
        ids.actor,
        fecha,
        fecha,
      );
    const fin = nodoFinal(nodo(ids.nodoB));
    const ramas = [
      captura('d-abs', Dimension.TIPO_DEPENDENCIA, 'ABSTINENCIA_FISICA', 2),
      captura('d-tol', Dimension.TIPO_DEPENDENCIA, 'TOLERANCIA', 3),
      captura('c-pos', Dimension.TIPO_CRAVING, 'POSITIVO', 4),
      captura('c-neg', Dimension.TIPO_CRAVING, 'NEGATIVO', 5),
    ];
    const sinRegla = (id: string, origen: string, destino: string, orden = 1) =>
      new TransicionConversacional(
        id,
        ids.flujo,
        origen,
        destino,
        orden,
        null,
        fecha,
      );
    cargarArbol(
      new ArbolConversacional(
        flujoGrupal(),
        [nodo(ids.nodoA), ...ramas, fin],
        [
          ...salidas(ids.nodoA, 'd-abs', ['si']),
          ...salidas(ids.nodoA, 'd-tol', ['no']).map((t) =>
            t.actualizar({ ordenEvaluacion: 2 }),
          ),
          sinRegla('t1', 'd-abs', 'c-pos'),
          sinRegla('t2', 'd-tol', 'c-neg'),
          sinRegla('t3', 'c-pos', ids.nodoB),
          sinRegla('t4', 'c-neg', ids.nodoB),
        ],
      ),
    );

    await useCase.execute(ids.flujo, ids.actor);

    expect(repository.guardarFlujos).toHaveBeenCalledTimes(1);
  });

  it('RF-30B: no publica un nodo que captura una variable deshabilitada', async () => {
    const arbolConVariable = arbolGrupalConPerfil();
    const primero = arbolConVariable.nodos[0];
    primero.contenido.variable = {
      codigo: 'NIVEL_CRAVING',
    };
    cargarArbol(arbolConVariable);
    const casoDeUso = new PublicarFlujoUseCase(
      repository,
      variableNodoServicePrueba([
        variablesSeed.nivelCraving.deshabilitar(false),
      ]),
      unidadFlujoPrueba(),
    );

    await expect(casoDeUso.execute(ids.flujo, ids.actor)).rejects.toMatchObject(
      {
        codigo: 'VARIABLE_DESHABILITADA',
        detalles: { id_nodo: primero.idNodo, codigo: 'NIVEL_CRAVING' },
      },
    );
    expect(repository.guardarFlujo.mock.calls).toHaveLength(0);
  });
});

describe('PublicarFlujoUseCase · flujo SOS (RF-43)', () => {
  const repository = repositorioSimulado();
  let useCase: PublicarFlujoUseCase;

  function flujoSos(
    estado = EstadoFlujoConversacional.BORRADOR,
  ): FlujoConversacional {
    return new FlujoConversacional(
      ids.flujo,
      'Protocolo SOS',
      ModalidadConversacional.SOS,
      estado,
      1,
      ids.actor,
      fecha,
      estado === EstadoFlujoConversacional.BORRADOR ? null : fecha,
    );
  }

  function nodoInicialSos(): NodoConversacional {
    const inicial = nodo(ids.nodoA);
    inicial.contenido.entrada = {
      tipo: 'ESCALA',
      min: 0,
      max: 10,
      paso: 1,
      obligatorio: false,
    };
    inicial.contenido.variable = { codigo: 'NIVEL_CRAVING' };
    return inicial;
  }

  function salidaSos(destino = ids.nodoB): TransicionConversacional {
    return new TransicionConversacional(
      ids.transicion,
      ids.flujo,
      ids.nodoA,
      destino,
      1,
      construirReglaPorDefecto(nodoInicialSos().contenido),
      fecha,
    );
  }

  function arbolSos(nodoA = nodoInicialSos()): ArbolConversacional {
    return conFinal(
      new ArbolConversacional(
        flujoSos(),
        [nodoA, nodo(ids.nodoB)],
        [salidaSos()],
      ),
    );
  }

  beforeEach(() => {
    jest.resetAllMocks();
    repository.buscarPublicadoUnico.mockResolvedValue(null);
    useCase = new PublicarFlujoUseCase(
      repository,
      variableNodoServicePrueba(),
      unidadFlujoPrueba(),
    );
  });

  it('publica un flujo SOS válido sin exigir captura de perfil', async () => {
    repository.obtenerArbol.mockResolvedValue(arbolSos());

    const respuesta = await useCase.execute(ids.flujo, ids.actor);

    expect(repository.buscarPublicadoUnico).toHaveBeenCalledWith(
      ModalidadConversacional.SOS,
    );
    const [[guardado]] = repository.guardarFlujos.mock.calls.at(-1)!;
    expect(guardado.modalidad).toBe(ModalidadConversacional.SOS);
    expect(respuesta.estado).toBe(EstadoFlujoConversacional.PUBLICADO);
  });

  it.each([
    { tipo: 'NUMERICO' },
    { min: 1 },
    { max: 5 },
    { paso: 2 },
    { obligatorio: true },
  ])(
    'rechaza una configuración incorrecta de la pregunta inicial (%j)',
    async (cambio) => {
      const inicial = nodoInicialSos();
      inicial.contenido.entrada = {
        ...(inicial.contenido.entrada as object),
        ...cambio,
      };
      repository.obtenerArbol.mockResolvedValue(arbolSos(inicial));

      await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toMatchObject(
        {
          codigo: 'FLUJO_SOS_INVALIDO',
          detalles: { nodo_inicial_invalido: [ids.nodoA] },
        },
      );
      expect(repository.guardarFlujos.mock.calls).toHaveLength(0);
    },
  );

  it('rechaza la pregunta sin NIVEL_CRAVING o sin una salida para la omisión', async () => {
    const inicial = nodoInicialSos();
    const valido = arbolSos();
    delete inicial.contenido.variable;
    repository.obtenerArbol
      .mockResolvedValueOnce(arbolSos(inicial))
      .mockResolvedValueOnce(
        new ArbolConversacional(valido.flujo, valido.nodos, []),
      );

    for (let caso = 0; caso < 2; caso++) {
      await expect(useCase.execute(ids.flujo, ids.actor)).rejects.toMatchObject(
        {
          codigo: 'FLUJO_SOS_INVALIDO',
          detalles: { nodo_inicial_invalido: [ids.nodoA] },
        },
      );
    }
  });

  // El botón SOS no puede quedarse sin flujo mientras se cambia de versión.
  it('publica una versión SOS nueva archivando la anterior en la misma operación', async () => {
    repository.obtenerArbol.mockResolvedValue(arbolSos());
    repository.buscarPublicadoUnico.mockResolvedValue(
      flujoSos(EstadoFlujoConversacional.PUBLICADO),
    );
    repository.guardarFlujos.mockClear();

    await useCase.execute(ids.flujo, ids.actor);

    const [guardados] = repository.guardarFlujos.mock.calls[0];
    expect(guardados.map((flujo) => flujo.estado)).toEqual([
      EstadoFlujoConversacional.ARCHIVADO,
      EstadoFlujoConversacional.PUBLICADO,
    ]);
  });

  it('rechaza nodos que capturan perfil clínico', async () => {
    const captura = nodoCaptura(idNodoDependencia, Dimension.TIPO_DEPENDENCIA);
    repository.obtenerArbol.mockResolvedValue(
      conFinal(
        new ArbolConversacional(
          flujoSos(),
          [nodoInicialSos(), captura, nodo(ids.nodoB)],
          [
            salidaSos(captura.idNodo),
            ...salidas(
              captura.idNodo,
              ids.nodoB,
              DOMINIO[Dimension.TIPO_DEPENDENCIA],
            ),
          ],
        ),
      ),
    );

    const error = await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(FlujoSosInvalidoException);
    expect((error as FlujoSosInvalidoException).detalles).toEqual({
      nodos_con_captura_perfil: [idNodoDependencia],
      nodos_con_contenido_cronograma: [],
      nodo_inicial_invalido: [],
    });
    expect(repository.guardarFlujo).not.toHaveBeenCalled();
  });

  it('rechaza nodos ligados a contenido del cronograma', async () => {
    const base = nodoInicialSos();
    const conContenido = new NodoConversacional(
      base.idNodo,
      base.idFlujo,
      base.idTipoNodo,
      base.nombreTipoNodo,
      base.contenido,
      true,
      base.orden,
      '00000000-0000-4000-8000-0000000000c1',
      base.creadoPor,
      base.fechaCreacion,
      base.fechaActualizacion,
    );
    repository.obtenerArbol.mockResolvedValue(arbolSos(conContenido));

    const error = await useCase
      .execute(ids.flujo, ids.actor)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(FlujoSosInvalidoException);
    expect(
      (error as FlujoSosInvalidoException).detalles
        .nodos_con_contenido_cronograma,
    ).toEqual([ids.nodoA]);
  });
});
