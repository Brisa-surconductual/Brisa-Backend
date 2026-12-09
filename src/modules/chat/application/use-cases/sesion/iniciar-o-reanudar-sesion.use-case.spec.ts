import { rechazoHttp } from '../../../../../../test/support/excepciones-http';
import { CalcularUbicacionTemporalUsuarioUseCase } from '../../../../cronograma/application/use-cases/cronograma/calcular-ubicacion-temporal-usuario.use-case';
import { UbicacionTemporalUsuarioDtoResponse } from '../../../../cronograma/application/dto/cronograma/ubicacion-temporal-usuario.dto-response';
import { ArbolConversacional } from '../../../domain/entities/flujo/arbol-conversacional.entity';
import { FlujoConversacional } from '../../../domain/entities/flujo/flujo-conversacional.entity';
import { NodoConversacional } from '../../../domain/entities/flujo/nodo-conversacional.entity';
import { EstadoFlujoConversacional } from '../../../domain/enums/estado-flujo-conversacional.enum';
import { ModalidadConversacional } from '../../../domain/enums/modalidad-conversacional-enum';
import { ArbolConversacionalRepository } from '../../../domain/repositories/arbol-conversacional.repository';
import { SesionConversacionalRepository } from '../../../domain/repositories/sesion-conversacional.repository';
import { UnidadesTemporalesChatPort } from '../../../../cronograma/application/ports/unidades-temporales-chat.port';
import { SesionConversacional } from '../../../domain/entities/sesion/sesion-conversacional.entity';
import { IniciarOReanudarSesionUseCase } from './iniciar-o-reanudar-sesion.use-case';
import { PresentarHistorialConversacionalService } from '../../services/presentar-historial-conversacional.service';
import {
  EstadoSesionRecuperado,
  RecuperarSesionConversacionalService,
} from '../../services/recuperar-sesion-conversacional.service';
import { presentadorNodoPrueba } from '../../support/testing/presentacion-nodo.fixture';
import {
  ArbolYaCompletadoException,
  SesionActivaExistenteException,
} from '../../../domain/exceptions';

describe('IniciarOReanudarSesionUseCase', () => {
  const ids = {
    usuario: '00000000-0000-4000-8000-000000000001',
    flujo: '00000000-0000-4000-8000-000000000002',
    nodo: '00000000-0000-4000-8000-000000000003',
    sesion: '00000000-0000-4000-8000-000000000004',
    tipoNodo: '00000000-0000-4000-8000-000000000005',
  };

  const fecha = new Date('2026-10-19T12:00:00Z');

  const sesiones = {
    buscarPorIdYUsuario: jest.fn(),
    buscarUltimaNoCompletada: jest.fn(),
    sesionesCompletadasPorUnidad: jest.fn(),
    guardar: jest.fn(),
  };

  const arboles = {
    buscarPublicadoDeUnidad: jest.fn(),
    obtenerArbol: jest.fn(),
    buscarNodosPorIds: jest.fn(),
  };

  const unidades = {
    unidadesDelUsuario: jest.fn(),
  };
  const UN_DIA = 24 * 60 * 60 * 1000;
  const UNIDAD_1 = {
    idUnidadTemporal: 'unidad-1',
    nombre: 'Semana 1',
    orden: 1,
    fechaApertura: new Date(Date.now() - 8 * UN_DIA),
  };
  const UNIDAD_2 = {
    idUnidadTemporal: 'unidad-2',
    nombre: 'Semana 2',
    orden: 2,
    fechaApertura: new Date(Date.now() - UN_DIA),
  };
  const UNIDAD_3 = {
    idUnidadTemporal: 'unidad-3',
    nombre: 'Semana 3',
    orden: 3,
    fechaApertura: new Date(Date.now() + UN_DIA),
  };
  /** Cada unidad completada, con la sesión en que se completó. */
  const completar = (...idsUnidad: string[]) =>
    sesiones.sesionesCompletadasPorUnidad.mockResolvedValue(
      new Map(idsUnidad.map((id) => [id, `sesion-${id}`])),
    );

  const calcularUbicacion = {
    execute: jest.fn(),
  };

  const asignacionCronograma = {
    existeAsignacion: jest.fn(),
  };

  const recuperar = jest.fn<
    Promise<EstadoSesionRecuperado | null>,
    [string, string]
  >();
  const consultarCompletada = jest.fn<
    Promise<EstadoSesionRecuperado | null>,
    [string, string]
  >();
  const presentador = presentadorNodoPrueba();

  const casoDeUso = new IniciarOReanudarSesionUseCase(
    sesiones as unknown as SesionConversacionalRepository,
    arboles as unknown as ArbolConversacionalRepository,
    unidades as unknown as UnidadesTemporalesChatPort,
    calcularUbicacion as unknown as CalcularUbicacionTemporalUsuarioUseCase,
    asignacionCronograma,
    {
      async recuperar<T>(
        sesion: string,
        usuario: string,
        finalizar: (estado: EstadoSesionRecuperado) => Promise<T>,
      ) {
        const estado = await recuperar(sesion, usuario);
        return estado === null ? null : finalizar(estado);
      },
      async consultarCompletada<T>(
        sesion: string,
        usuario: string,
        finalizar: (estado: EstadoSesionRecuperado) => Promise<T>,
      ) {
        const estado = await consultarCompletada(sesion, usuario);
        return estado === null ? null : finalizar(estado);
      },
    } as unknown as RecuperarSesionConversacionalService,
    presentador,
    new PresentarHistorialConversacionalService(
      arboles as unknown as ArbolConversacionalRepository,
      presentador,
    ),
  );

  const flujo = new FlujoConversacional(
    ids.flujo,
    'Árbol grupal',
    ModalidadConversacional.GRUPAL,
    EstadoFlujoConversacional.PUBLICADO,
    1,
    ids.usuario,
    fecha,
    fecha,
  );

  const nodo = new NodoConversacional(
    ids.nodo,
    ids.flujo,
    ids.tipoNodo,
    'MENSAJE',
    { texto: 'Bienvenido' },
    true,
    1,
    null,
    ids.usuario,
    fecha,
    fecha,
  );

  const crearSesion = (estado: 'ACTIVA' | 'PAUSADA') =>
    new SesionConversacional(
      ids.sesion,
      ids.usuario,
      ids.flujo,
      1,
      ModalidadConversacional.GRUPAL,
      null,
      null,
      ids.nodo,
      estado,
      fecha,
      fecha,
    );

  const sesion = crearSesion('ACTIVA');

  const ubicacion: UbicacionTemporalUsuarioDtoResponse = {
    id_usuario: ids.usuario,
    id_cronograma_usuario: ids.usuario,
    id_cronograma: ids.usuario,
    id_unidad_temporal: ids.usuario,
    nombre_unidad: 'Semana 1',
    orden_unidad: 1,
    fecha_calculo: fecha,
    tiempo_efectivo_transcurrido_segundos: 0,
    cronograma_finalizado: false,
    mensaje: null,
  };

  beforeEach(() => {
    jest.resetAllMocks();

    calcularUbicacion.execute.mockResolvedValue(ubicacion);
    arboles.buscarNodosPorIds.mockResolvedValue([nodo]);
    asignacionCronograma.existeAsignacion.mockResolvedValue(true);
    completar();
    unidades.unidadesDelUsuario.mockResolvedValue([UNIDAD_1, UNIDAD_2]);
    recuperar.mockResolvedValue({
      sesion,
      nodo,
      historial: { hayMas: false, interacciones: [] },
      recuperadaDesdeHistorial: false,
    });
  });

  it('reanuda una sesión existente sin volver a determinar modalidad ni árbol', async () => {
    sesiones.buscarUltimaNoCompletada.mockResolvedValue(sesion);
    const resultado = await casoDeUso.execute(ids.usuario);

    expect(resultado.reanudada).toBe(true);
    expect(resultado.sesion.id_sesion).toBe(ids.sesion);
    expect(resultado.nodo_actual.id_nodo).toBe(ids.nodo);
    expect(resultado.ubicacion_temporal.nombre_unidad).toBe('Semana 1');

    expect(unidades.unidadesDelUsuario).not.toHaveBeenCalled();
    expect(sesiones.guardar).not.toHaveBeenCalled();
  });

  it('presenta el estado activo que devolvió la recuperación de una sesión pausada', async () => {
    sesiones.buscarUltimaNoCompletada.mockResolvedValue(crearSesion('PAUSADA'));

    const resultado = await casoDeUso.execute(ids.usuario);

    expect(resultado.reanudada).toBe(true);
    expect(resultado.sesion.estado_actual).toBe('ACTIVA');
    expect(recuperar).toHaveBeenCalledWith(ids.sesion, ids.usuario);
    expect(sesiones.guardar).not.toHaveBeenCalled();
  });

  it('incluye la última secuencia y el cursor del historial recuperado', async () => {
    sesiones.buscarUltimaNoCompletada.mockResolvedValue(sesion);
    recuperar.mockResolvedValue({
      sesion,
      nodo,
      recuperadaDesdeHistorial: true,
      historial: {
        hayMas: true,
        interacciones: [22, 41].map((secuencia) => ({
          secuencia,
          idInteraccion: String(secuencia),
          timestampInteraccion: fecha,
          idNodo: ids.nodo,
          idNodoDestino: ids.nodo,
          tipoEntrada: 'CONTINUAR',
          valor: null,
        })),
      },
    });
    const resultado = await casoDeUso.execute(ids.usuario);
    expect(resultado.recuperada_desde_historial).toBe(true);
    expect(resultado.sesion.ultima_secuencia).toBe(41);
    expect(resultado.historial_reciente.siguiente_cursor).toBe(22);
    expect(
      resultado.historial_reciente.items.map((item) => item.secuencia),
    ).toEqual([22, 41]);
    expect(resultado.nodo_actual).toEqual({
      id_nodo: ids.nodo,
      tipo_nodo: 'MENSAJE',
      es_terminal: true,
      disponibilidad: { habilitado: true, habilita_aprox: null },
      bloques: [{ orden: 1, tipo: 'TEXTO', texto: 'Bienvenido' }],
      entrada: null,
    });
  });

  it('responde SIN_CRONOGRAMA (422) sin crear sesión', async () => {
    sesiones.buscarUltimaNoCompletada.mockResolvedValue(null);
    asignacionCronograma.existeAsignacion.mockResolvedValue(false);

    await expect(
      rechazoHttp(casoDeUso.execute(ids.usuario)),
    ).rejects.toMatchObject({
      status: 422,
      response: {
        codigo: 'SIN_CRONOGRAMA',
      },
    });

    expect(calcularUbicacion.execute).not.toHaveBeenCalled();
    expect(unidades.unidadesDelUsuario).not.toHaveBeenCalled();
    expect(sesiones.guardar).not.toHaveBeenCalled();
  });

  it('propaga errores de infraestructura al verificar la asignación', async () => {
    sesiones.buscarUltimaNoCompletada.mockResolvedValue(null);

    asignacionCronograma.existeAsignacion.mockRejectedValue(
      new Error('Error de conexión a PostgreSQL'),
    );

    await expect(casoDeUso.execute(ids.usuario)).rejects.toThrow(
      'Error de conexión a PostgreSQL',
    );

    expect(calcularUbicacion.execute).not.toHaveBeenCalled();
    expect(sesiones.guardar).not.toHaveBeenCalled();
  });

  it('propaga errores del cálculo temporal sin crear una sesión', async () => {
    sesiones.buscarUltimaNoCompletada.mockResolvedValue(null);

    calcularUbicacion.execute.mockRejectedValue(
      new Error('Error interno de Cronograma'),
    );

    await expect(casoDeUso.execute(ids.usuario)).rejects.toThrow(
      'Error interno de Cronograma',
    );

    expect(unidades.unidadesDelUsuario).not.toHaveBeenCalled();
    expect(sesiones.guardar).not.toHaveBeenCalled();
  });

  describe('conversación por unidad temporal', () => {
    const completada = new SesionConversacional(
      ids.sesion,
      ids.usuario,
      ids.flujo,
      1,
      ModalidadConversacional.GRUPAL,
      null,
      null,
      ids.nodo,
      'COMPLETADA',
      fecha,
      fecha,
    );

    beforeEach(() => {
      sesiones.buscarUltimaNoCompletada.mockResolvedValue(null);
      unidades.unidadesDelUsuario.mockResolvedValue([
        UNIDAD_1,
        UNIDAD_2,
        UNIDAD_3,
      ]);
      arboles.buscarPublicadoDeUnidad.mockResolvedValue(flujo);
      arboles.obtenerArbol.mockResolvedValue(
        new ArbolConversacional(flujo, [nodo], []),
      );
      consultarCompletada.mockResolvedValue({
        sesion: completada,
        nodo,
        historial: { hayMas: false, interacciones: [] },
        recuperadaDesdeHistorial: false,
      });
    });

    it('quien va atrasado empieza por la primera unidad sin completar', async () => {
      const resultado = await casoDeUso.execute(ids.usuario);

      expect(arboles.buscarPublicadoDeUnidad).toHaveBeenCalledWith('unidad-1');
      expect(resultado).toMatchObject({
        reanudada: false,
        siguiente_unidad: null,
        programa_completado: false,
      });
      expect(sesiones.guardar).toHaveBeenCalledWith(
        expect.objectContaining({
          idFlujoConversacional: ids.flujo,
          versionArbolUtilizada: 1,
          modalidadActiva: ModalidadConversacional.GRUPAL,
          tipoDependencia: null,
          tipoCraving: null,
          idNodoActual: ids.nodo,
          estadoActual: 'ACTIVA',
        }),
      );
    });

    it('completada una unidad, sigue con la siguiente ya iniciada', async () => {
      completar('unidad-1');

      await casoDeUso.execute(ids.usuario);

      expect(arboles.buscarPublicadoDeUnidad).toHaveBeenCalledWith('unidad-2');
    });

    it('al día: devuelve la última completada y la fecha de la siguiente unidad', async () => {
      completar('unidad-1', 'unidad-2');

      const resultado = await casoDeUso.execute(ids.usuario);

      expect(consultarCompletada).toHaveBeenCalledWith(
        'sesion-unidad-2',
        ids.usuario,
      );
      expect(resultado.sesion.estado_actual).toBe('COMPLETADA');
      expect(resultado.programa_completado).toBe(false);
      expect(resultado.siguiente_unidad).toEqual({
        id_unidad_temporal: 'unidad-3',
        nombre_unidad: 'Semana 3',
        orden_unidad: 3,
        fecha_apertura: UNIDAD_3.fechaApertura.toISOString(),
      });
      expect(sesiones.guardar).not.toHaveBeenCalled();
    });

    it('con todas las unidades completas informa el programa completado', async () => {
      completar('unidad-1', 'unidad-2', 'unidad-3');

      const resultado = await casoDeUso.execute(ids.usuario);

      expect(resultado.programa_completado).toBe(true);
      expect(resultado.siguiente_unidad).toBeNull();
    });

    it('si la primera unidad no ha abierto responde UNIDAD_NO_INICIADA con su fecha', async () => {
      unidades.unidadesDelUsuario.mockResolvedValue([UNIDAD_3]);

      await expect(casoDeUso.execute(ids.usuario)).rejects.toMatchObject({
        codigo: 'UNIDAD_NO_INICIADA',
        detalles: { habilita_aprox: UNIDAD_3.fechaApertura.toISOString() },
      });
    });

    it('sin flujo publicado en la unidad responde SIN_FLUJO_PUBLICADO (404)', async () => {
      arboles.buscarPublicadoDeUnidad.mockResolvedValue(null);

      await expect(
        rechazoHttp(casoDeUso.execute(ids.usuario)),
      ).rejects.toMatchObject({
        status: 404,
        response: { codigo: 'SIN_FLUJO_PUBLICADO' },
      });
      expect(sesiones.guardar).not.toHaveBeenCalled();
    });

    it('reanuda la sesión creada en paralelo cuando el guardado detecta una activa', async () => {
      sesiones.buscarUltimaNoCompletada
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(sesion);
      sesiones.guardar.mockRejectedValueOnce(
        new SesionActivaExistenteException(),
      );

      const resultado = await casoDeUso.execute(ids.usuario);

      expect(resultado.reanudada).toBe(true);
      expect(resultado.sesion.id_sesion).toBe(ids.sesion);
    });

    it('si la unidad se completó en paralelo, pasa a la siguiente', async () => {
      sesiones.sesionesCompletadasPorUnidad
        .mockResolvedValueOnce(new Map())
        .mockResolvedValueOnce(new Map([['unidad-1', 'sesion-unidad-1']]));
      sesiones.guardar.mockRejectedValueOnce(new ArbolYaCompletadoException());

      await casoDeUso.execute(ids.usuario);

      expect(arboles.buscarPublicadoDeUnidad.mock.calls).toEqual([
        ['unidad-1'],
        ['unidad-2'],
      ]);
    });

    it('informa ESTADO_INCONSISTENTE si el guardado la rechaza dos veces', async () => {
      sesiones.guardar.mockRejectedValue(new ArbolYaCompletadoException());

      await expect(casoDeUso.execute(ids.usuario)).rejects.toMatchObject({
        codigo: 'ESTADO_INCONSISTENTE',
      });
      expect(sesiones.guardar).toHaveBeenCalledTimes(2);
    });
  });
});
