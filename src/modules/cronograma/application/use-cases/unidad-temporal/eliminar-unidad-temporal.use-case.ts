import {Injectable} from '@nestjs/common';
import {UnidadTemporalNoEncontradaException} from "../../../domain/exeption/unidades-temporales/unidad-temporal-no-encotrada.exception";
import {UnidadTemporalRepository} from '../../../domain/repositories/unidad-temporal.repository';
import {EliminarUnidadTemporalDtoRequest} from "../../dto/unidadTemporal/eliminar-unidad-temporal.dto.request";
import {EliminarUnidadTemporalDtoResponse} from "../../dto/unidadTemporal/eliminar-unidad-temporal.dto.response";
import {unidadTemporalEnEjecucionException} from "../../../domain/exeption/unidades-temporales/unidad-temporal-en-ejecucion.expetion";
import {unidadTemporalUtilizadaPorUsuariosException} from "../../../domain/exeption/unidades-temporales/unidad-temporal-utilizada-por-usuarios.exeption";
import {ContenidoCronogramaRepository} from "../../../domain/repositories/contenido-cronograma.repository";
import {unidadTemporalConContenidoException} from "../../../domain/exeption/contenido-cronograma/unidad-temporal-con-contenido.exeption";
import {unidadTemporalFinalizadaException} from "../../../domain/exeption/unidades-temporales/unidad-temporal-finalizada.expetion";
import {ReordenarUnidadTemporalService} from "../../service/reordenar-unidad-temporal.service";
import { CronogramaRepository } from "../../../domain/repositories/cronograma.repository";
import { EstadoCronograma } from "../../../domain/enums/estado-cronograma.enum";
import { UnidadesTemporalesNoContinuasException } from "../../../domain/exeption/unidades-temporales/unidades-temporales-no-continuas.exception";
import { FlujosDeUnidadPort } from "../../ports/flujos-de-unidad.port";
import { UnidadConFlujoPublicadoException } from "../../../domain/exeption/unidades-temporales/conversacion-de-unidad.exception";
import { buscarRupturaContinuidad } from "../../../domain/policies/continuidad-unidades-temporales.policy";


@Injectable()
export class EliminarUnidadTemporalUseCase {

    constructor(
        private readonly unidadTemporalRepository: UnidadTemporalRepository,
        private readonly reordenarUnidadTemporalService: ReordenarUnidadTemporalService,
        private readonly contenidoCronogramaRepository: ContenidoCronogramaRepository,
        private readonly cronogramaRepository: CronogramaRepository,
        private readonly flujosDeUnidad: FlujosDeUnidadPort,
    ) {}

    async execute(dto: EliminarUnidadTemporalDtoRequest): Promise<EliminarUnidadTemporalDtoResponse> {
        
        const unidadTemporal = await this.unidadTemporalRepository.obtenerPorIdUnidadTemporal(dto.idUnidadTemporal);

        if (!unidadTemporal) {
            throw new UnidadTemporalNoEncontradaException();
        }

        if (unidadTemporal.utilizada_por_usuario === true) {
            throw new unidadTemporalUtilizadaPorUsuariosException();
        }

        if  (unidadTemporal.fecha_inicio <= new Date() && unidadTemporal.fecha_fin >= new Date()) {
            throw new unidadTemporalEnEjecucionException();
        } else if (unidadTemporal.fecha_fin < new Date()) {
            throw new unidadTemporalFinalizadaException();
        }


        const contenidosAsociados = await this.contenidoCronogramaRepository.existeContenidoParaUnidadTemporal(dto.idUnidadTemporal);
        if (contenidosAsociados === true) {
            throw new unidadTemporalConContenidoException();
        }

        const { publicado } = await this.flujosDeUnidad.consultar(dto.idUnidadTemporal);
        if (publicado) {
            throw new UnidadConFlujoPublicadoException();
        }

        const unidadesTemporales = await this.unidadTemporalRepository.obtenerPorCronograma(
            unidadTemporal.id_cronograma,
        )

        const hermanas = unidadesTemporales.filter(
            (u) => u.id_unidad_Temporal !== unidadTemporal.id_unidad_Temporal,
        )

        // En un cronograma activo no se puede borrar una unidad intermedia:
        // dejaría días sin unidad entre la anterior y la siguiente.
        const cronograma = await this.cronogramaRepository.buscarPorId(unidadTemporal.id_cronograma);
        if (cronograma?.estado === EstadoCronograma.ACTIVO) {
            const ruptura = buscarRupturaContinuidad(
                hermanas.map((u) => ({ nombre: String(u.nombre), fechaInicio: u.fecha_inicio, fechaFin: u.fecha_fin })),
            );
            if (ruptura) {
                throw new UnidadesTemporalesNoContinuasException(ruptura);
            }
        }

        const reordenamientoHermanas = this.reordenarUnidadTemporalService.recalcularOrden(hermanas);

        await this.unidadTemporalRepository.eliminarConReordenamiento(
            dto.idUnidadTemporal,
            reordenamientoHermanas,
        );
        
        return EliminarUnidadTemporalDtoResponse.crear();

    }
}