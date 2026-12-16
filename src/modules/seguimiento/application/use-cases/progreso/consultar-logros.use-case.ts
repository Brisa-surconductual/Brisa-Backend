import { Injectable } from '@nestjs/common';
import {
  ProgresoRepository,
  type LogroCatalogo,
} from '../../ports/progreso.repository';

export interface RespuestaLogros {
  total_catalogo: number;
  total_alcanzados: number;
  logros: LogroCatalogo[];
}

/** RF-72: pantalla «Mis logros» del estudiante. */
@Injectable()
export class ConsultarLogrosUseCase {
  constructor(private readonly repositorio: ProgresoRepository) {}

  async execute(idUsuario: string): Promise<RespuestaLogros> {
    const logros = await this.repositorio.catalogoLogros(idUsuario);
    return {
      total_catalogo: logros.length,
      total_alcanzados: logros.filter((l) => l.alcanzado).length,
      // La condición técnica solo se muestra de los logros ya alcanzados.
      logros: logros.map((l) => ({
        ...l,
        condicion: l.alcanzado ? l.condicion : null,
      })),
    };
  }
}
