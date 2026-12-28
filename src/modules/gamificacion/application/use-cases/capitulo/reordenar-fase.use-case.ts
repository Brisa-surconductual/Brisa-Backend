import { Injectable } from '@nestjs/common';
import type { FaseNarrativa } from '../../../domain/enums/fase-narrativa.enum';
import { OrdenDeFaseIncompletoException } from '../../../domain/exceptions/estructura-narrativa.exceptions';
import { exigirModificable } from '../../../domain/policies/estado-estructura.policy';
import { CapituloRepository } from '../../../domain/repositories/capitulo.repository';
import type { FaseDtoResponse } from '../../dto/capitulo.dto-response';
import { EstadoEstructuraService } from '../../services/estado-estructura.service';

@Injectable()
export class ReordenarFaseUseCase {
  constructor(
    private readonly capitulos: CapituloRepository,
    private readonly estados: EstadoEstructuraService,
  ) {}

  async execute(
    fase: FaseNarrativa,
    recibidos: string[],
  ): Promise<FaseDtoResponse> {
    const ids = recibidos.map((id) => id.toLowerCase());
    const actuales = await this.deLaFase(fase);
    const porId = new Map(actuales.map((c) => [c.id_capitulo, c]));
    if (
      ids.length !== actuales.length ||
      new Set(ids).size !== ids.length ||
      !ids.every((id) => porId.has(id))
    ) {
      throw new OrdenDeFaseIncompletoException();
    }
    // Se reparten los números que ya había: un hueco no obliga a mover a quien
    // conserva su sitio, que puede ser un capítulo intocable.
    const numeros = actuales.map((c) => c.orden_capitulo).sort((x, y) => x - y);
    const cambios = ids
      .map((idCapitulo, i) => ({ idCapitulo, ordenCapitulo: numeros[i] }))
      .filter(
        (c) => porId.get(c.idCapitulo)?.orden_capitulo !== c.ordenCapitulo,
      );
    for (const { idCapitulo } of cambios) {
      exigirModificable(porId.get(idCapitulo)!.estado_estructura);
    }

    await this.capitulos.reordenar(fase, cambios);
    return { id_fase: fase, capitulos: await this.deLaFase(fase) };
  }

  private async deLaFase(fase: FaseNarrativa) {
    const todos = await this.capitulos.listar();
    return this.estados.describir(todos.filter((c) => c.fase === fase));
  }
}
