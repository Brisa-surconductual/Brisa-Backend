import { Injectable } from '@nestjs/common';
import { FaseNarrativa } from '../../../domain/enums/fase-narrativa.enum';
import { CapituloRepository } from '../../../domain/repositories/capitulo.repository';
import type { EstructuraNarrativaDtoResponse } from '../../dto/capitulo.dto-response';
import { EstadoEstructuraService } from '../../services/estado-estructura.service';

@Injectable()
export class ListarCapitulosUseCase {
  constructor(
    private readonly capitulos: CapituloRepository,
    private readonly estados: EstadoEstructuraService,
  ) {}

  async execute(): Promise<EstructuraNarrativaDtoResponse> {
    const todos = await this.estados.describir(await this.capitulos.listar());
    // Las tres fases son fijas: se presentan aunque estén vacías.
    return {
      fases: Object.values(FaseNarrativa).map((fase) => ({
        id_fase: fase,
        capitulos: todos.filter((c) => c.id_fase === fase),
      })),
    };
  }
}
