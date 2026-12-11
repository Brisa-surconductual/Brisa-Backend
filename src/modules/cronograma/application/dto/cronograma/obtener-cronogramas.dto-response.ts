import { IsBoolean, IsDate, IsEnum, IsString } from 'class-validator';
import type { CohorteDelCronograma } from '../../ports/cohortes-de-cronograma.port';
import { Cronograma } from '../../../domain/entities/cronograma.entity';
import type { RangoPlantilla } from '../../../domain/repositories/cronograma.repository';
import { diaDeActivacion } from '../../../domain/policies/inicio-unidad-desde-activacion.policy';
import { EstadoCronograma } from '../../../domain/enums/estado-cronograma.enum';

export class ObtenerCronogramasDtoResponse {
  @IsString()
  idCronograma: string;

  @IsString()
  nombreCronograma: string;

  @IsEnum(EstadoCronograma)
  estado: EstadoCronograma;

  @IsBoolean()
  esBase: boolean;

  /** Día de activación (`YYYY-MM-DD`): ninguna unidad empieza antes. */
  fechaActivacion: string | null;

  /** Cohorte vigente dueña del cronograma; null si está libre. */
  cohorte: CohorteDelCronograma | null;

  /** Primera fecha de la plantilla (`YYYY-MM-DD`); null si no tiene unidades. */
  inicioPlantilla: string | null;

  /** Última fecha de la plantilla (`YYYY-MM-DD`); null si no tiene unidades. */
  finPlantilla: string | null;

  @IsDate()
  fechaCreacion: Date;

  @IsDate()
  fechaActualizacion: Date;

  static respuesta(
    cronogramas: Cronograma[],
    cohortes: ReadonlyMap<string, CohorteDelCronograma> = new Map(),
    rangos: ReadonlyMap<string, RangoPlantilla> = new Map(),
  ): ObtenerCronogramasDtoResponse[] {
    return cronogramas.map((cronograma): ObtenerCronogramasDtoResponse => {
      const response = new ObtenerCronogramasDtoResponse();
      response.idCronograma = cronograma.id_cronograma;
      response.nombreCronograma = cronograma.nombre_cronograma;
      response.estado = cronograma.estado;
      response.esBase = cronograma.es_base;
      response.fechaActivacion = diaDeActivacion(cronograma);
      response.cohorte = cohortes.get(cronograma.id_cronograma) ?? null;
      const rango = rangos.get(cronograma.id_cronograma);
      response.inicioPlantilla = rango?.inicio ?? null;
      response.finPlantilla = rango?.fin ?? null;
      response.fechaCreacion = cronograma.fecha_creacion;
      response.fechaActualizacion = cronograma.fecha_actualizacion;
      return response;
    });
  }
}
