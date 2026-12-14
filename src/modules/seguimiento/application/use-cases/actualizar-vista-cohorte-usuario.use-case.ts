import { Injectable } from '@nestjs/common';
import type {
  CalculadorIndicadores,
  Indicador,
  ResultadoCalculo,
} from '../ports/calculador-indicadores';
import { VistaCohortePort } from '../ports/vista-cohorte.port';

/** RF-78: va al final de la tabla para leer los indicadores ya persistidos. */
@Injectable()
export class ActualizarVistaCohorteUsuarioUseCase implements CalculadorIndicadores {
  readonly indicadores = ['VISTA_COHORTE'] as const;

  constructor(private readonly vista: VistaCohortePort) {}

  async calcular(
    idUsuario: string,
    solicitados: Indicador[],
  ): Promise<ResultadoCalculo> {
    const snapshots = await this.vista.actualizarPorUsuario(idUsuario);
    return {
      indicadores: solicitados.map((indicador) => ({
        indicador,
        estado: 'ACTUALIZADO' as const,
        evidencia: { snapshots },
      })),
    };
  }
}
