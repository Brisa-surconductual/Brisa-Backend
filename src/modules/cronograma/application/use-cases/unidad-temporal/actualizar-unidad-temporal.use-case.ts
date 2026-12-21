import { Injectable } from "@nestjs/common";
import { UnidadTemporalRepository } from "../../../domain/repositories/unidad-temporal.repository";
import { ActualizarUnidadTemporalDtoRequest } from "../../dto/unidadTemporal/actualizar-unidad-temporal.dto-request";
import { ActualizarUnidadTemporalDtoResponse } from "../../dto/unidadTemporal/actualizar-unidad-temporal.dto-response";
import { UnidadTemporalNoEncontradaException } from '../../../domain/exeption/unidades-temporales/unidad-temporal-no-encotrada.exception';
import { exigirUnidadEditable } from '../../../domain/policies/edicion-unidad-temporal.policy';
import { UnidadTemporal } from "../../../domain/entities/unidad-temporal.entity";
import { ConsistenciaFechasVO } from "../../../domain/value-objects/cosistencia-fechas.vo";
import { ValidarSolapamientoTemporalService } from "../../service/validar-solapamiento-temporal.service";
import { ReordenarUnidadTemporalService } from "../../service/reordenar-unidad-temporal.service";
import { CronogramaRepository } from "../../../domain/repositories/cronograma.repository";
import { EstadoCronograma } from "../../../domain/enums/estado-cronograma.enum";
import { UnidadesTemporalesNoContinuasException } from "../../../domain/exeption/unidades-temporales/unidades-temporales-no-continuas.exception";
import { exigirInicioDesdeActivacion } from "../../../domain/policies/inicio-unidad-desde-activacion.policy";
import { FlujosDeUnidadPort } from "../../ports/flujos-de-unidad.port";
import { UnidadConNodosFueraDeRangoException } from "../../../domain/exeption/unidades-temporales/conversacion-de-unidad.exception";
import { buscarRupturaContinuidad, diasDeUnidad } from "../../../domain/policies/continuidad-unidades-temporales.policy";

@Injectable()
export class ActualizarUnidadTemporalUseCase {
    constructor(
        private readonly unidadTemporalRepository: UnidadTemporalRepository,
        private readonly validarSolapamientoTemporalService: ValidarSolapamientoTemporalService,
        private readonly reordenarUnidadTemporalService: ReordenarUnidadTemporalService,
        private readonly cronogramaRepository: CronogramaRepository,
        private readonly flujosDeUnidad: FlujosDeUnidadPort,
    ) {}

    async execute(dto: ActualizarUnidadTemporalDtoRequest): Promise<ActualizarUnidadTemporalDtoResponse> {
        if (dto.tiene_historia !== undefined && dto.nombre === undefined && dto.fecha_inicio === undefined && dto.fecha_fin === undefined) {
            const unidad = await this.unidadTemporalRepository.actualizarHistoria(dto.idUnidadTemporal, dto.tiene_historia);
            return ActualizarUnidadTemporalDtoResponse.respuesta(dto.idUnidadTemporal, unidad);
        }

        const unidadTemporal = await this.unidadTemporalRepository.obtenerPorIdUnidadTemporal(dto.idUnidadTemporal);
        if (!unidadTemporal) {
            throw new UnidadTemporalNoEncontradaException();
        }

        exigirUnidadEditable(unidadTemporal, new Date());

        const nombreFinal = dto.nombre ?? unidadTemporal.nombre;
        const fechaInicioFinal = dto.fecha_inicio ?? unidadTemporal.fecha_inicio;
        const fechaFinFinal = dto.fecha_fin ?? unidadTemporal.fecha_fin;

        const fechasConsistentes = new ConsistenciaFechasVO(fechaInicioFinal, fechaFinFinal);

        const unidadesDelCronograma = await this.unidadTemporalRepository.obtenerPorCronograma(
            unidadTemporal.id_cronograma,
        );
        const hermanas = unidadesDelCronograma.filter(
            (u) => u.id_unidad_Temporal !== unidadTemporal.id_unidad_Temporal,
        );

        const fechasCambiaron =
            fechasConsistentes.fecha_inicio.getTime() !== unidadTemporal.fecha_inicio.getTime() ||
            fechasConsistentes.fecha_fin.getTime() !== unidadTemporal.fecha_fin.getTime();

        const cronograma = fechasCambiaron
            ? await this.cronogramaRepository.buscarPorId(unidadTemporal.id_cronograma)
            : null;

        if (cronograma) {
            exigirInicioDesdeActivacion(cronograma, fechasConsistentes.fecha_inicio);
        }

        if (fechasCambiaron) {
            this.validarSolapamientoTemporalService.validarSolapamiento(
                hermanas,
                fechasConsistentes.fecha_inicio,
                fechasConsistentes.fecha_fin,
            );
        }

        // La unidad no puede acortarse dejando nodos de su conversación por fuera.
        if (fechasCambiaron) {
            const { ultimoDia } = await this.flujosDeUnidad.consultar(dto.idUnidadTemporal);
            if (ultimoDia > diasDeUnidad(fechasConsistentes.fecha_inicio, fechasConsistentes.fecha_fin)) {
                throw new UnidadConNodosFueraDeRangoException(ultimoDia);
            }
        }

        // En un cronograma activo, la edición no puede dejar días sin unidad:
        // cada unidad empieza el día siguiente al fin de la anterior.
        if (fechasCambiaron) {
            if (cronograma?.estado === EstadoCronograma.ACTIVO) {
                const ruptura = buscarRupturaContinuidad([
                    ...hermanas.map((u) => ({ nombre: String(u.nombre), fechaInicio: u.fecha_inicio, fechaFin: u.fecha_fin })),
                    { nombre: String(nombreFinal), fechaInicio: fechasConsistentes.fecha_inicio, fechaFin: fechasConsistentes.fecha_fin },
                ]);
                if (ruptura) {
                    throw new UnidadesTemporalesNoContinuasException(ruptura);
                }
            }
        }

        // Construir la unidad ya actualizada (orden temporal, se recalcula abajo)
        const unidadActualizada = UnidadTemporal.actualizar(
            unidadTemporal,
            nombreFinal,
            fechasConsistentes.fecha_inicio,
            fechasConsistentes.fecha_fin,
            unidadTemporal.orden_unidad, // provisional
            dto.tiene_historia ?? unidadTemporal.tiene_historia,
        );

        // Recalcular orden de TODAS (hermanas + la editada) según fecha
        const nuevoOrden = this.reordenarUnidadTemporalService.recalcularOrden([
            ...hermanas,
            unidadActualizada,
        ]);

        const ordenFinalPropio = nuevoOrden.find(
            (o) => o.id_unidad_temporal === unidadActualizada.id_unidad_Temporal,
        )!.orden_unidad;

        const unidadConOrdenFinal = UnidadTemporal.actualizar(
            unidadTemporal,
            nombreFinal,
            fechasConsistentes.fecha_inicio,
            fechasConsistentes.fecha_fin,
            ordenFinalPropio,
            dto.tiene_historia ?? unidadTemporal.tiene_historia,
        );

        const ordenParaHermanas = nuevoOrden.filter(
            (o) => o.id_unidad_temporal !== unidadActualizada.id_unidad_Temporal,
        );

        if (dto.tiene_historia !== undefined) {
            const unidad = await this.unidadTemporalRepository.actualizarConReordenamiento(
                unidadConOrdenFinal, ordenParaHermanas, dto.tiene_historia,
            );
            return ActualizarUnidadTemporalDtoResponse.respuesta(dto.idUnidadTemporal, unidad);
        }

        await this.unidadTemporalRepository.actualizarConReordenamiento(
            unidadConOrdenFinal,
            ordenParaHermanas,
        );

        return ActualizarUnidadTemporalDtoResponse.respuesta(dto.idUnidadTemporal);
    }
}
