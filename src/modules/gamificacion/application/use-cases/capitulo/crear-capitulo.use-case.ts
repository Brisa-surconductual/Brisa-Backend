import { Injectable } from '@nestjs/common';
import { UnidadesConHistoriaPort } from '../../../../cronograma/application/ports/unidades-con-historia.port';
import { EstadoEstructura } from '../../../domain/enums/estado-estructura.enum';
import { SinUnidadesConHistoriaException } from '../../../domain/exceptions/estructura-narrativa.exceptions';
import {
  CapituloRepository,
  type PosicionCapitulo,
} from '../../../domain/repositories/capitulo.repository';
import {
  aCapituloDto,
  type CapituloDtoResponse,
} from '../../dto/capitulo.dto-response';

import { consultarCronograma } from '../../services/consultar-cronograma';

@Injectable()
export class CrearCapituloUseCase {
  constructor(
    private readonly capitulos: CapituloRepository,
    private readonly unidades: UnidadesConHistoriaPort,
  ) {}

  async execute(posicion: PosicionCapitulo): Promise<CapituloDtoResponse> {
    const hayUnidades = await consultarCronograma(() =>
      this.unidades.existeUnidadConHistoria(),
    );
    if (!hayUnidades) {
      throw new SinUnidadesConHistoriaException();
    }
    // Recién creado: nadie lo completó ni está asignado.
    return aCapituloDto(
      await this.capitulos.crear(posicion),
      EstadoEstructura.DEFINIDO,
    );
  }
}
