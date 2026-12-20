import { Injectable } from '@nestjs/common';
import { CronogramaUbicacionPort } from '../../../cronograma/application/ports/cronograma-ubicacion.port';
import { UnidadesTemporalesChatPort } from '../../../cronograma/application/ports/unidades-temporales-chat.port';
import type { UnidadConsumo } from '../../domain/consumo/frecuencia-consumo.calculador';
import type { LimitesUnidad } from '../../domain/policies/unidad-terminada.policy';

@Injectable()
export class UnidadesConsumoService {
  constructor(
    private readonly ubicacion: CronogramaUbicacionPort,
    private readonly unidades: UnidadesTemporalesChatPort,
  ) {}

  async listar(
    idUsuario: string,
    ahora: Date,
  ): Promise<(UnidadConsumo & LimitesUnidad)[]> {
    const [{ unidades }, metadatos] = await Promise.all([
      this.ubicacion.unidadesEfectivasUsuario(idUsuario, ahora),
      this.unidades.unidadesDelUsuario(idUsuario),
    ]);
    const porId = new Map(metadatos.map((u) => [u.idUnidadTemporal, u]));
    return unidades.map((u, indice) => ({
      id_unidad_temporal: u.id_unidad_temporal,
      nombre_unidad: porId.get(u.id_unidad_temporal)?.nombre ?? '',
      orden_unidad: porId.get(u.id_unidad_temporal)?.orden ?? indice + 1,
      inicio: u.fecha_inicio_efectiva,
      fin: u.fecha_fin_efectiva,
      inicio_instante: u.inicio_instante,
      fin_instante: u.fin_instante,
    }));
  }
}
