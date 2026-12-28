import { Injectable } from '@nestjs/common';
import { UnidadesConHistoriaPort } from '../../../cronograma/application/ports/unidades-con-historia.port';
import { calcularEstadoEstructura } from '../../domain/policies/estado-estructura.policy';
import type { CapituloConUso } from '../../domain/repositories/capitulo.repository';
import {
  aCapituloDto,
  type CapituloDtoResponse,
} from '../dto/capitulo.dto-response';

import { consultarCronograma } from './consultar-cronograma';

/** Une los hechos de M-06 con la publicación de cronogramas de M-04. */
@Injectable()
export class EstadoEstructuraService {
  constructor(private readonly unidades: UnidadesConHistoriaPort) {}

  async describir(capitulos: CapituloConUso[]): Promise<CapituloDtoResponse[]> {
    const activos = new Set(
      await consultarCronograma(() =>
        this.unidades.cronogramasActivos([
          ...new Set(capitulos.flatMap((c) => c.idsCronograma)),
        ]),
      ),
    );
    return capitulos.map((c) =>
      aCapituloDto(
        c,
        calcularEstadoEstructura({
          completado: c.completado,
          publicado: c.idsCronograma.some((id) => activos.has(id)),
        }),
      ),
    );
  }
}
