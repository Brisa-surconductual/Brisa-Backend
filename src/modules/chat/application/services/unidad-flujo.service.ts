import { Injectable } from '@nestjs/common';
import {
  UnidadesTemporalesChatPort,
  type UnidadTemporalChat,
} from '../../../cronograma/application/ports/unidades-temporales-chat.port';
import { ArbolConversacional } from '../../domain/entities/flujo/arbol-conversacional.entity';
import { FlujoConversacional } from '../../domain/entities/flujo/flujo-conversacional.entity';
import {
  ContenidoFueraDeUnidadException,
  DiaUnidadFueraDeRangoException,
  FlujoNoAjustadoAUnidadException,
  FlujoSinUnidadTemporalException,
  UnidadTemporalFlujoNoEncontradaException,
} from '../../domain/exceptions';
import { unidadSinProblemas } from '../../domain/results/diagnostico-unidad';

/** RF-25: reglas de un flujo grupal y sus nodos dentro de su unidad temporal. */
@Injectable()
export class UnidadFlujoService {
  constructor(private readonly unidades: UnidadesTemporalesChatPort) {}

  async obtener(idUnidadTemporal: string): Promise<UnidadTemporalChat> {
    const unidad = await this.unidades.buscar(idUnidadTemporal);
    if (unidad === null) throw new UnidadTemporalFlujoNoEncontradaException();
    return unidad;
  }

  /** Valida solo lo que trae el nodo: un borrador puede estar incompleto. */
  async validarNodo(
    flujo: FlujoConversacional,
    cambios: { diaUnidad?: number | null; idContenido?: string | null },
  ): Promise<void> {
    const dia = cambios.diaUnidad ?? null;
    const idContenido = cambios.idContenido ?? null;
    if (flujo.idUnidadTemporal === null) {
      if (dia !== null) throw new FlujoSinUnidadTemporalException();
      return;
    }
    if (dia !== null) {
      const { dias } = await this.obtener(flujo.idUnidadTemporal);
      if (dia < 1 || dia > dias) throw new DiaUnidadFueraDeRangoException(dias);
    }
    if (idContenido !== null) {
      const permitidos = await this.unidades.contenidosDelChat(
        flujo.idUnidadTemporal,
      );
      if (!permitidos.has(idContenido))
        throw new ContenidoFueraDeUnidadException();
    }
  }

  /** Devuelve la unidad si el árbol completo se puede publicar en ella. */
  async validarPublicacion(
    arbol: ArbolConversacional,
  ): Promise<UnidadTemporalChat> {
    const idUnidad = arbol.flujo.idUnidadTemporal;
    if (idUnidad === null) throw new FlujoSinUnidadTemporalException();
    const unidad = await this.obtener(idUnidad);
    const diagnostico = arbol.diagnosticarUnidad(
      unidad.dias,
      await this.unidades.contenidosDelChat(idUnidad),
    );
    if (!unidadSinProblemas(diagnostico))
      throw new FlujoNoAjustadoAUnidadException(diagnostico);
    return unidad;
  }
}
