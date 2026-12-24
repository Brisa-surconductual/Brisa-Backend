import type { EstadoEstructura } from '../../domain/enums/estado-estructura.enum';
import type { FaseNarrativa } from '../../domain/enums/fase-narrativa.enum';
import type { CapituloConUso } from '../../domain/repositories/capitulo.repository';

export interface CapituloDtoResponse {
  id_capitulo: string;
  id_fase: FaseNarrativa;
  orden_capitulo: number;
  estado_estructura: EstadoEstructura;
}

export interface FaseDtoResponse {
  id_fase: FaseNarrativa;
  capitulos: CapituloDtoResponse[];
}

export interface EstructuraNarrativaDtoResponse {
  fases: FaseDtoResponse[];
}

export const aCapituloDto = (
  capitulo: CapituloConUso,
  estado: EstadoEstructura,
): CapituloDtoResponse => ({
  id_capitulo: capitulo.idCapitulo,
  id_fase: capitulo.fase,
  orden_capitulo: capitulo.ordenCapitulo,
  estado_estructura: estado,
});
