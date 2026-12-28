import { Injectable } from '@nestjs/common';
import { CapituloNoEncontradoException } from '../../../domain/exceptions/estructura-narrativa.exceptions';
import { exigirModificable } from '../../../domain/policies/estado-estructura.policy';
import {
  CapituloRepository,
  type PosicionCapitulo,
} from '../../../domain/repositories/capitulo.repository';
import type { CapituloDtoResponse } from '../../dto/capitulo.dto-response';
import { EstadoEstructuraService } from '../../services/estado-estructura.service';

@Injectable()
export class ActualizarCapituloUseCase {
  constructor(
    private readonly capitulos: CapituloRepository,
    private readonly estados: EstadoEstructuraService,
  ) {}

  async execute(
    idCapitulo: string,
    cambios: Partial<PosicionCapitulo>,
  ): Promise<CapituloDtoResponse> {
    const actual = await this.capitulos.buscar(idCapitulo);
    if (!actual) throw new CapituloNoEncontradoException();
    const [{ estado_estructura }] = await this.estados.describir([actual]);
    exigirModificable(estado_estructura);

    const [salida] = await this.estados.describir([
      await this.capitulos.actualizar(idCapitulo, cambios),
    ]);
    return salida;
  }
}
