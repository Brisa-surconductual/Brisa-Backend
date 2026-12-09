import { FalloOperacionChatException } from '../../ports/errores-operacion-chat';
import { ReglaConversacionalException } from '../../exceptions/errores-operacion-chat';
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { CalcularUbicacionTemporalUsuarioUseCase } from '../../../../cronograma/application/use-cases/cronograma/calcular-ubicacion-temporal-usuario.use-case';
import { UnidadesTemporalesChatPort } from '../../../../cronograma/application/ports/unidades-temporales-chat.port';
import { CronogramaSinUnidadesTemporalesException } from '../../../../cronograma/domain/exeption/cronograma/cronograma-sin-unidades-temporales.exeption';
import { UbicacionTemporalUsuarioDtoResponse } from '../../../../cronograma/application/dto/cronograma/ubicacion-temporal-usuario.dto-response';
import { ModalidadConversacional } from '../../../domain/enums/modalidad-conversacional-enum';
import { ArbolConversacionalRepository } from '../../../domain/repositories/arbol-conversacional.repository';
import { SesionConversacionalRepository } from '../../../domain/repositories/sesion-conversacional.repository';
import { SesionConversacional } from '../../../domain/entities/sesion/sesion-conversacional.entity';
import {
  SesionActivaExistenteException,
  UnidadNoIniciadaException,
} from '../../../domain/exceptions';
import {
  ArbolYaCompletadoException,
  EstadoSesionInconsistenteException,
} from '../../../domain/exceptions/sesion.exceptions';
import { AsignacionCronogramaChatRepository } from '../../../domain/repositories/asignacion-cronograma-chat.repository';
import {
  AvanceProgramaDtoResponse,
  InicioSesionConversacionalDtoResponse,
} from '../../dto/sesion-conversacional.dto-response';
import { HistorialConversacionalInconsistenteException } from '../../exceptions/historial-conversacional-inconsistente.exception';
import { PresentarHistorialConversacionalService } from '../../services/presentar-historial-conversacional.service';
import { PresentarNodoActualService } from '../../services/presentar-nodo-actual.service';
import {
  EstadoSesionRecuperado,
  RecuperarSesionConversacionalService,
} from '../../services/recuperar-sesion-conversacional.service';

@Injectable()
export class IniciarOReanudarSesionUseCase {
  constructor(
    private readonly sesiones: SesionConversacionalRepository,
    private readonly arboles: ArbolConversacionalRepository,
    private readonly unidades: UnidadesTemporalesChatPort,
    private readonly calcularUbicacion: CalcularUbicacionTemporalUsuarioUseCase,
    private readonly asignacionCronograma: AsignacionCronogramaChatRepository,
    private readonly recuperacion: RecuperarSesionConversacionalService,
    private readonly presentarNodo: PresentarNodoActualService,
    private readonly presentarHistorial: PresentarHistorialConversacionalService,
  ) {}

  async execute(
    idUsuario: string,
  ): Promise<InicioSesionConversacionalDtoResponse> {
    const existente = await this.sesiones.buscarUltimaNoCompletada(idUsuario);
    const tieneCronograma =
      await this.asignacionCronograma.existeAsignacion(idUsuario);
    if (!tieneCronograma) {
      throw new ReglaConversacionalException(
        'NO_PROCESABLE',
        'El usuario no tiene un cronograma asignado.',
        'SIN_CRONOGRAMA',
      );
    }

    const ubicacion = await this.calcularUbicacion.execute(idUsuario);
    if (existente !== null) {
      const respuesta = await this.recuperacion.recuperar(
        existente.idSesion,
        idUsuario,
        (estado) => this.construirRespuesta(estado, true, ubicacion),
      );
      if (respuesta !== null) return respuesta;
    }

    return this.atenderUnidad(idUsuario, ubicacion);
  }

  /**
   * Primera unidad ya iniciada y sin completar; si el estudiante está al día,
   * su última conversación completada y cuándo sigue la siguiente.
   */
  private async atenderUnidad(
    idUsuario: string,
    ubicacion: UbicacionTemporalUsuarioDtoResponse,
    esReintento = false,
  ): Promise<InicioSesionConversacionalDtoResponse> {
    const [unidades, completadas] = await Promise.all([
      this.unidades.unidadesDelUsuario(idUsuario),
      this.sesiones.sesionesCompletadasPorUnidad(idUsuario),
    ]);
    const ahora = new Date();
    const pendiente = unidades.find(
      (unidad) => !completadas.has(unidad.idUnidadTemporal),
    );
    if (pendiente !== undefined && pendiente.fechaApertura <= ahora)
      return this.iniciarUnidad(
        idUsuario,
        pendiente.idUnidadTemporal,
        ubicacion,
        esReintento,
      );

    const ultima = unidades.findLast((unidad) =>
      completadas.has(unidad.idUnidadTemporal),
    );
    if (ultima === undefined) {
      if (pendiente === undefined)
        throw new CronogramaSinUnidadesTemporalesException();
      throw new UnidadNoIniciadaException(pendiente.fechaApertura);
    }

    const avance: AvanceProgramaDtoResponse = {
      programa_completado: pendiente === undefined,
      siguiente_unidad:
        pendiente === undefined
          ? null
          : {
              id_unidad_temporal: pendiente.idUnidadTemporal,
              nombre_unidad: pendiente.nombre,
              orden_unidad: pendiente.orden,
              fecha_apertura: pendiente.fechaApertura.toISOString(),
            },
    };
    const respuesta = await this.recuperacion.consultarCompletada(
      completadas.get(ultima.idUnidadTemporal) as string,
      idUsuario,
      (estado) => this.construirRespuesta(estado, false, ubicacion, avance),
    );
    if (respuesta === null) throw new EstadoSesionInconsistenteException();
    return respuesta;
  }

  /** Todos los estudiantes recorren el flujo grupal de la unidad (MVP). */
  private async iniciarUnidad(
    idUsuario: string,
    idUnidadTemporal: string,
    ubicacion: UbicacionTemporalUsuarioDtoResponse,
    esReintento: boolean,
  ): Promise<InicioSesionConversacionalDtoResponse> {
    const flujo = await this.arboles.buscarPublicadoDeUnidad(idUnidadTemporal);
    if (flujo === null) {
      throw new ReglaConversacionalException(
        'NO_ENCONTRADO',
        'La unidad temporal del usuario no tiene un árbol publicado.',
        'SIN_FLUJO_PUBLICADO',
      );
    }

    const arbol = await this.arboles.obtenerArbol(flujo.idFlujo);
    const nodoInicial = arbol?.nodos.find((nodo) => nodo.esNodoInicial);
    if (nodoInicial === undefined || nodoInicial.idFlujo !== flujo.idFlujo) {
      throw new FalloOperacionChatException(
        'FALLO_INTERNO',
        'El árbol publicado no tiene un nodo inicial disponible.',
        'NODO_INICIAL_NO_DISPONIBLE',
        undefined,
      );
    }

    const nueva = SesionConversacional.iniciar(
      {
        idSesion: randomUUID(),
        idUsuario,
        idFlujoConversacional: flujo.idFlujo,
        versionArbolUtilizada: flujo.version,
        modalidadActiva: ModalidadConversacional.GRUPAL,
        tipoDependencia: null,
        tipoCraving: null,
        idNodoInicial: nodoInicial.idNodo,
      },
      new Date(),
    );

    const respuestaNueva = await this.construirRespuesta(
      {
        sesion: nueva,
        nodo: nodoInicial,
        historial: { interacciones: [], hayMas: false },
        recuperadaDesdeHistorial: false,
      },
      false,
      ubicacion,
    );
    try {
      await this.sesiones.guardar(nueva);
    } catch (error: unknown) {
      // Otra petición completó la unidad entre la lectura y el guardado.
      if (error instanceof ArbolYaCompletadoException) {
        if (esReintento) throw new EstadoSesionInconsistenteException();
        return this.atenderUnidad(idUsuario, ubicacion, true);
      }
      if (!(error instanceof SesionActivaExistenteException)) throw error;

      const concurrente =
        await this.sesiones.buscarUltimaNoCompletada(idUsuario);
      if (concurrente === null) throw new EstadoSesionInconsistenteException();
      const respuesta = await this.recuperacion.recuperar(
        concurrente.idSesion,
        idUsuario,
        (estado) => this.construirRespuesta(estado, true, ubicacion),
      );
      if (respuesta === null) throw new EstadoSesionInconsistenteException();
      return respuesta;
    }
    return respuestaNueva;
  }

  private async construirRespuesta(
    estado: EstadoSesionRecuperado,
    reanudada: boolean,
    ubicacion: UbicacionTemporalUsuarioDtoResponse,
    avance?: AvanceProgramaDtoResponse,
  ): Promise<InicioSesionConversacionalDtoResponse> {
    const { sesion, nodo, historial, recuperadaDesdeHistorial } = estado;
    try {
      const [actual, reciente] = await Promise.all([
        this.presentarNodo.preparar(sesion, nodo),
        this.presentarHistorial.presentar(
          historial,
          sesion.idFlujoConversacional,
        ),
      ]);
      return InicioSesionConversacionalDtoResponse.crear(
        sesion,
        actual.nodo,
        reciente,
        ubicacion,
        {
          reanudada,
          recuperadaDesdeHistorial,
        },
        avance,
      );
    } catch (error: unknown) {
      if (error instanceof HistorialConversacionalInconsistenteException)
        throw new EstadoSesionInconsistenteException();
      throw error;
    }
  }
}
