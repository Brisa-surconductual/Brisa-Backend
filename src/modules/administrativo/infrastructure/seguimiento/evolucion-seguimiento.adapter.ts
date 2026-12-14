import { Injectable } from '@nestjs/common';
import { VistaCohortePort } from '../../../seguimiento/application/ports/vista-cohorte.port';
import {
  EvolucionSeguimientoPort,
  type ConsultaEvolucionSeguimiento,
  type ResultadoEvolucionSeguimiento,
} from '../../application/ports/evolucion-seguimiento.port';
import { proyectarNiveles } from './seguimiento-agregado.adapter';

@Injectable()
export class EvolucionSeguimientoAdapter implements EvolucionSeguimientoPort {
  constructor(private readonly vista: VistaCohortePort) {}

  async obtener(
    id_cohorte: string,
    consulta?: ConsultaEvolucionSeguimiento,
  ): Promise<ResultadoEvolucionSeguimiento> {
    const filas = await this.vista.obtener(
      id_cohorte,
      consulta?.modalidad_terapeutica,
      false,
    );
    const actual = filas.find((fila) => fila.idUnidad === null);
    if (!actual) return { id_cohorte, estado: 'PENDIENTE' };
    return {
      id_cohorte,
      estado: 'ACTUALIZADO',
      datos: {
        fecha_actualizacion: actual.fecha.toISOString(),
        id_ultima_unidad_transcurrida: actual.ultimaUnidadTranscurrida,
        indicadores: filas
          .filter((fila) => fila.idUnidad !== null)
          .map((fila) => ({
            id_unidad_temporal: fila.idUnidad,
            adherencia_promedio: fila.adherencia,
            nivel_progreso_distribucion: Object.fromEntries(
              proyectarNiveles(fila.niveles).map(
                ({ nivel, total_usuarios }) => [nivel, total_usuarios],
              ),
            ),
            craving_promedio: fila.craving,
            alertas_pendientes: fila.alertas,
            alertas_generadas: fila.alertasGeneradas,
          })),
      },
    };
  }
}
