import { Injectable } from '@nestjs/common';
import { UnidadTemporalRepository } from '../../../domain/repositories/unidad-temporal.repository';
import { crearContenidoCronogramaDtoRequest } from '../../dto/contenidoUnidadTemporal/crear-contenido-cronograma.dto-request';
import { crearContenidoCronogramaDtoResponse } from '../../dto/contenidoUnidadTemporal/crear-contenido-cronograma.dto-response.dto';
import { ContenidoCronogramaRepository } from '../../../domain/repositories/contenido-cronograma.repository';
import { ContenidoCronograma } from '../../../domain/entities/contenido-cronograma.entity';
import { ContenidoRepository } from '../../../domain/repositories/contenido.repository';
import { ContenidoCronogramaContenidoNoEncontradoException } from '../../../domain/exeption/contenido-cronograma/contenido-cronograma-contenido-no-encontrado.exeption';
import { UnidadTemporalNoEncontradaException } from '../../../domain/exeption/unidades-temporales/unidad-temporal-no-encotrada.exception';
import { ContenidoUnicaUnidadTemporalException } from '../../../domain/exeption/contenido/contenido-unica-unidad-temporal.exeption';
import { ReordenarContenidoTemporalService } from '../../service/reordenar-contenido-temporal.service';
import { finDelUltimoDia } from '../../../domain/policies/continuidad-unidades-temporales.policy';

@Injectable()
export class AsociarContenidoUnidadTemporalUseCase {
  constructor(
    private readonly unidadTemporalRepository: UnidadTemporalRepository,
    private readonly contenidoCronogramaRepository: ContenidoCronogramaRepository,
    private readonly reordenarContenidoTemporalService: ReordenarContenidoTemporalService,
    private readonly contenidoRepository: ContenidoRepository,
  ) {}

  async execute(
    contenido: crearContenidoCronogramaDtoRequest,
  ): Promise<crearContenidoCronogramaDtoResponse> {
    const contenidoExistente = await this.contenidoRepository.buscarPorId(
      contenido.idContenido,
    );
    if (!contenidoExistente) {
      throw new ContenidoCronogramaContenidoNoEncontradoException();
    }

    const unidadTemporal =
      await this.unidadTemporalRepository.obtenerPorIdUnidadTemporal(
        contenido.idUnidadTemporal,
      );
    if (!unidadTemporal) {
      throw new UnidadTemporalNoEncontradaException();
    }

    // Un contenido se programa a lo sumo una vez POR cronograma: varios
    // cronogramas pueden reutilizarlo con sus propias unidades y fechas.
    const yaAsociado =
      await this.contenidoCronogramaRepository.obtenerPorIdContenidoEnCronograma(
        contenido.idContenido,
        unidadTemporal.id_cronograma,
      );
    if (yaAsociado) {
      throw new ContenidoUnicaUnidadTemporalException();
    }

    // El contenido está disponible mientras dura su unidad temporal.
    const inicio = unidadTemporal.fecha_inicio;
    const fin = finDelUltimoDia(unidadTemporal.fecha_fin);

    const contenidosExistente =
      await this.contenidoCronogramaRepository.obtnerPorIdUnidadTemporal(
        contenido.idUnidadTemporal,
      );

    const nuevaAsociacionTentativa = ContenidoCronograma.crear(
      contenido.idContenido,
      contenido.idUnidadTemporal,
      // Todos comparten fechas: el nuevo va al final.
      Number.MAX_SAFE_INTEGER,
      inicio,
      fin,
    );

    const nuevoOrden = this.reordenarContenidoTemporalService.recalcularOrden([
      ...contenidosExistente,
      nuevaAsociacionTentativa,
    ]);

    const ordenAsignado = nuevoOrden.find(
      (o) =>
        o.id_contenido_cronograma ===
        nuevaAsociacionTentativa.id_contenido_cronograma,
    )!.orden_contenido;

    const asociacionCronogramaUnidadTemporal = ContenidoCronograma.crear(
      contenido.idContenido,
      contenido.idUnidadTemporal,
      ordenAsignado,
      inicio,
      fin,
    );

    const ordenParaHermanas = nuevoOrden.filter(
      (o) =>
        o.id_contenido_cronograma !==
        nuevaAsociacionTentativa.id_contenido_cronograma,
    );

    await this.contenidoCronogramaRepository.crearConReordenamiento(
      asociacionCronogramaUnidadTemporal,
      ordenParaHermanas,
    );

    return crearContenidoCronogramaDtoResponse.crear(ordenAsignado);
  }
}
