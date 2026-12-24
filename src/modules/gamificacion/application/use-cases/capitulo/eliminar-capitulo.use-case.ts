import { Injectable } from '@nestjs/common';
import { CapituloNoEncontradoException } from '../../../domain/exceptions/estructura-narrativa.exceptions';
import { exigirModificable } from '../../../domain/policies/estado-estructura.policy';
import { CapituloRepository } from '../../../domain/repositories/capitulo.repository';
import { EstadoEstructuraService } from '../../services/estado-estructura.service';

@Injectable()
export class EliminarCapituloUseCase {
  constructor(
    private readonly capitulos: CapituloRepository,
    private readonly estados: EstadoEstructuraService,
  ) {}

  async execute(idCapitulo: string): Promise<void> {
    const actual = await this.capitulos.buscar(idCapitulo);
    if (!actual) throw new CapituloNoEncontradoException();
    const [{ estado_estructura }] = await this.estados.describir([actual]);
    exigirModificable(estado_estructura);

    await this.capitulos.eliminar(idCapitulo);
  }
}
