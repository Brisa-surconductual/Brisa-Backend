import { EstadoCronograma } from '../../../domain/enums/estado-cronograma.enum';
import { MotivoPausaNoDisponible } from '../../../domain/enums/motivo-pausa-no-disponible.enum';
import { mensajeCronogramaNoDisponible } from '../../exceptions/pausa-administrativa.exception';
import { CronogramaAsignadoParticipante } from '../../../domain/results/cronograma-asignado-usuario';

/** Respuesta de GET /cronograma/usuarios/:id_usuario/cronograma-asignado (RF-22B). */
export class CronogramaAsignadoParticipanteDtoResponse {
  tiene_cronograma!: boolean;
  id_cronograma!: string | null;
  nombre_cronograma!: string | null;
  estado_cronograma!: EstadoCronograma | null;
  fecha_inicio_usuario!: Date | null;
  fecha_fin_usuario!: Date | null;
  puede_registrar_pausa!: boolean;
  motivo_no_disponible!: MotivoPausaNoDisponible | null;
  /** Mismo texto que el error del POST para ese motivo; `null` si se puede registrar. */
  mensaje_no_disponible!: string | null;

  static crear({
    cronograma,
  }: CronogramaAsignadoParticipante): CronogramaAsignadoParticipanteDtoResponse {
    if (!cronograma) {
      return {
        tiene_cronograma: false,
        id_cronograma: null,
        nombre_cronograma: null,
        estado_cronograma: null,
        fecha_inicio_usuario: null,
        fecha_fin_usuario: null,
        puede_registrar_pausa: false,
        motivo_no_disponible: MotivoPausaNoDisponible.SIN_CRONOGRAMA_ASIGNADO,
        mensaje_no_disponible: mensajeCronogramaNoDisponible(
          MotivoPausaNoDisponible.SIN_CRONOGRAMA_ASIGNADO,
          null,
        ),
      };
    }

    const motivo = cronograma.motivoNoDisponible();
    return {
      tiene_cronograma: true,
      id_cronograma: cronograma.idCronograma,
      nombre_cronograma: cronograma.nombreCronograma,
      estado_cronograma: cronograma.estadoCronograma,
      fecha_inicio_usuario: cronograma.fechaInicioUsuario,
      fecha_fin_usuario: cronograma.fechaFinUsuario,
      puede_registrar_pausa: motivo === null,
      motivo_no_disponible: motivo,
      mensaje_no_disponible:
        motivo === null
          ? null
          : mensajeCronogramaNoDisponible(motivo, cronograma),
    };
  }
}
