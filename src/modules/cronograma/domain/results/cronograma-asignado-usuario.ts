import { EstadoCronograma } from '../enums/estado-cronograma.enum';
import { MotivoPausaNoDisponible } from '../enums/motivo-pausa-no-disponible.enum';
import {
  calcularRangoCronogramaUsuario,
  IntervaloUnidadTemporal,
} from '../policies/rango-cronograma-usuario.policy';

/** Cronograma asignado a un participante con su rango efectivo (RF-22B). */
export class CronogramaAsignadoUsuario {
  readonly fechaFinUsuario: Date | null;

  constructor(
    readonly idCronogramaUsuario: string,
    readonly idCronograma: string,
    readonly nombreCronograma: string,
    readonly estadoCronograma: EstadoCronograma,
    readonly fechaInicioUsuario: Date,
    unidades: readonly IntervaloUnidadTemporal[],
  ) {
    this.fechaFinUsuario =
      calcularRangoCronogramaUsuario(fechaInicioUsuario, unidades)?.fechaFin ??
      null;
  }

  motivoNoDisponible(): MotivoPausaNoDisponible | null {
    if (this.estadoCronograma !== EstadoCronograma.ACTIVO) {
      return MotivoPausaNoDisponible.CRONOGRAMA_NO_ACTIVO;
    }

    if (this.fechaFinUsuario === null) {
      return MotivoPausaNoDisponible.CRONOGRAMA_SIN_UNIDADES;
    }

    return null;
  }
}

/**
 * Participante (usuario ESTUDIANTE) y su cronograma asignado, si lo tiene.
 * Un participante tiene como máximo un cronograma (uq_cronograma_usuario_unico).
 */
export interface CronogramaAsignadoParticipante {
  idUsuario: string;
  cronograma: CronogramaAsignadoUsuario | null;
}
