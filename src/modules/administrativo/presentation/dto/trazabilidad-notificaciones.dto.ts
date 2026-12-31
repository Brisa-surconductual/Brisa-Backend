import {
  IsDateString,
  Matches,
  Validate,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { diaColombia } from '../../../notificaciones/domain/policies/motor-envio.policy';
import {
  FECHA,
  FechaFinNoAnteriorAInicio,
} from '../../application/dto/seguimiento-individual/interaccion-notificaciones.dto-request';

/** Hoy se permite; la fecha se compara con el día en hora de Colombia. */
@ValidatorConstraint({ name: 'fechaNoFutura', async: false })
class FechaNoFutura implements ValidatorConstraintInterface {
  validate(fecha: unknown): boolean {
    // El día de Colombia empieza a las 05:00Z: su parte de fecha es la local.
    const hoy = diaColombia(new Date()).inicio.toISOString().slice(0, 10);
    return typeof fecha === 'string' && fecha <= hoy;
  }
}

/** Query de la trazabilidad de envíos (RF-165): las dos fechas son obligatorias. */
export class TrazabilidadNotificacionesDto {
  @Matches(FECHA)
  @IsDateString({ strict: true })
  @Validate(FechaNoFutura)
  fecha_inicio!: string;

  @Matches(FECHA)
  @IsDateString({ strict: true })
  @Validate(FechaFinNoAnteriorAInicio)
  @Validate(FechaNoFutura)
  fecha_fin!: string;
}
