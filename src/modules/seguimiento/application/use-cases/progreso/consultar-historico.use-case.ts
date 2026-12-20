import { Injectable } from '@nestjs/common';
import {
  construirHistorico,
  type IndicadorHistorico,
} from '../../../domain/historico/historico-indicador';
import { unidadTerminada } from '../../../domain/policies/unidad-terminada.policy';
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
    const unidades = await this.unidades.listar(idUsuario, ahora);
    const iniciadas = unidades.filter((u) => u.inicio_instante <= ahora);
    const filas = await this.historial.listar(
      idUsuario,
      iniciadas.map((u) => u.id_unidad_temporal),
    );
    const terminadas = new Set(
      iniciadas
        .filter((u) => unidadTerminada(u, ahora))
        .map((u) => u.id_unidad_temporal),
    );
    return construirHistorico(
      consulta.indicador,
      filas,
      terminadas,
      consulta.ultimas,
    );
  }
}
