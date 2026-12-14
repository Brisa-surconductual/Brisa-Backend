import type { EntradaSeguimientoDiario } from '../../../diario/domain/results/datos-diario-seguimiento';
import {
  instanteVariable,
  type SesionConsolidable,
  type SolicitudConsolidacion,
} from '../../domain/consolidacion-chat';
import type { DeteccionCravingPort } from '../ports/deteccion-craving.port';

/** Usa el puerto de la transacción que ya consolida la sesión o la entrada. */
export class DetectarCravingElevadoUseCase {
  constructor(private readonly deteccion: DeteccionCravingPort) {}

  async evaluarSesion(
    solicitud: SolicitudConsolidacion,
    variables: SesionConsolidable['variables'],
  ): Promise<void> {
    if (solicitud.origen !== 'SOS' && solicitud.origen !== 'CIERRE_SESION')
      return;

    const maximo = variables.reduce<{ nivel: number; fecha: Date } | null>(
      (mayor, variable) => {
        if (
          variable.codigo !== 'NIVEL_CRAVING' ||
          typeof variable.valor !== 'number'
        )
          return mayor;
        if (mayor && variable.valor <= mayor.nivel) return mayor;
        return { nivel: variable.valor, fecha: instanteVariable(variable) };
      },
      null,
    );
    const origen = {
      idUsuario: solicitud.id_usuario,
      idRegistro: solicitud.id_sesion,
    };
    if (solicitud.origen === 'SOS') {
      const reportado = solicitud.nivel_craving_reportado;
      await this.deteccion.evaluar({
        ...origen,
        origen: 'SOS',
        nivelOriginal:
          maximo && (reportado === null || maximo.nivel > reportado)
            ? maximo.nivel
            : reportado,
        fecha: new Date(solicitud.timestamp),
      });
    } else if (maximo) {
      await this.deteccion.evaluar({
        ...origen,
        origen: 'CHAT',
        nivelOriginal: maximo.nivel,
        fecha: maximo.fecha,
      });
    }
  }

  async evaluarEntrada(
    idUsuario: string,
    entrada: EntradaSeguimientoDiario,
  ): Promise<void> {
    if (entrada.deseo_no_seguro || entrada.nivel_deseo_consumo === null) return;
    await this.deteccion.evaluar({
      idUsuario,
      origen: 'DIARIO',
      idRegistro: entrada.id_entrada,
      nivelOriginal: entrada.nivel_deseo_consumo,
      fecha: new Date(entrada.fecha_hora_registro),
    });
  }
}
