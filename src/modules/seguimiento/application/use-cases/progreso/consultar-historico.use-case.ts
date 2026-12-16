import { Injectable } from '@nestjs/common';
import { diaColombia } from '../../../domain/consumo/frecuencia-consumo.calculador';
import {
  construirHistorico,
  type IndicadorHistorico,
} from '../../../domain/historico/historico-indicador';
import { HistorialProgresoService } from '../../services/historial-progreso.service';
import { UnidadesConsumoService } from '../../services/unidades-consumo.service';

/** RF-76 y RF-81: evolución del usuario de la sesión; nunca recalcula. */
@Injectable()
export class ConsultarHistoricoUseCase {
  constructor(
    private readonly historial: HistorialProgresoService,
    private readonly unidades: UnidadesConsumoService,
  ) {}

  async execute(
    idUsuario: string,
    consulta: { indicador: IndicadorHistorico; ultimas?: number },
    ahora: Date = new Date(),
  ) {
    const hoy = diaColombia(ahora);
    const iniciadas = (await this.unidades.listar(idUsuario, ahora))
      .filter((u) => u.inicio <= hoy)
      .map((u) => u.id_unidad_temporal);
    const filas = await this.historial.listar(idUsuario, iniciadas);
    return construirHistorico(consulta.indicador, filas, hoy, consulta.ultimas);
  }
}
