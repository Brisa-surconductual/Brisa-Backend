import { Injectable } from '@nestjs/common';
import {
  NIVELES_SEGUIMIENTO,
  VistaCohortePort,
  type DistribucionProgreso,
} from '../../../seguimiento/application/ports/vista-cohorte.port';
import type {
  ConsultaFuenteAgregada,
  ResultadoFuenteAgregada,
} from '../../application/ports/fuente-vista-agregada.port';
import { SeguimientoAgregadoPort } from '../../application/ports/seguimiento-agregado.port';
import type { DatosConductuales } from '../../domain/entities/vistas-agregadas/vista-conductual.entity';
import { NivelProgreso } from '../../domain/enums/nivel-progreso.enum';

export function proyectarNiveles(niveles: DistribucionProgreso) {
  return NIVELES_SEGUIMIENTO.flatMap((nivel) => {
    const total = niveles[nivel];
    if (total === undefined) return [];
    return [
      {
        nivel: nivel === 'CONSOLIDADO' ? NivelProgreso.COMPLETADO : nivel,
        total_usuarios: total,
      },
    ];
  });
}

@Injectable()
export class SeguimientoAgregadoAdapter implements SeguimientoAgregadoPort {
  readonly filtrosSoportados = [
    'modalidad_terapeutica',
    'id_unidad_temporal',
  ] as const;

  constructor(private readonly vista: VistaCohortePort) {}

  async refrescarPorParticipante(idParticipante: string): Promise<void> {
    await this.vista.actualizarPorUsuario(idParticipante);
  }

  async obtener(
    id_cohorte: string,
    consulta?: ConsultaFuenteAgregada,
  ): Promise<ResultadoFuenteAgregada> {
    const filas = await this.vista.obtener(
      id_cohorte,
      consulta?.filtros?.modalidad_terapeutica,
      consulta?.incluirHistoricas === true,
    );
    const unidad = consulta?.filtros?.id_unidad_temporal ?? null;
    const fila = filas.find((s) => s.idUnidad === unidad);
    if (!fila?.tieneDatos) return { id_cohorte, estado: 'PENDIENTE' };
    const datos: DatosConductuales = {
      total_usuarios_activos: fila.totalParticipantes,
      distribucion_niveles_progreso: proyectarNiveles(fila.niveles),
      total_sin_participacion: fila.totalSinParticipacion,
      tasa_adherencia_promedio: fila.adherencia,
      alertas_inactividad_pendientes: fila.alertas.INACTIVIDAD,
      alertas_craving_pendientes: fila.alertas.CRAVING_ELEVADO,
      fecha_actualizacion: fila.fecha.toISOString(),
    };
    return { id_cohorte, estado: 'ACTUALIZADO', datos };
  }
}
