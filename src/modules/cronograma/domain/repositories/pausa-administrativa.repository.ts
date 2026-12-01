import { PausaAdministrativa } from '../entities/pausa-administrativa.entity';
import { CronogramaAsignadoParticipante } from '../results/cronograma-asignado-usuario';

export interface IntervaloPausaRegistrada {
  fechaInicio: Date;
  fechaFin: Date;
}

export abstract class PausaAdministrativaRepository {
  /** `null` si el usuario no existe o no es ESTUDIANTE. */
  abstract buscarCronogramaAsignado(
    idUsuario: string,
  ): Promise<CronogramaAsignadoParticipante | null>;

  /** Primera pausa no anulada que se solapa con el intervalo, o `null`. */
  abstract buscarPausaSolapada(
    idCronogramaUsuario: string,
    fechaInicio: Date,
    fechaFin: Date,
  ): Promise<IntervaloPausaRegistrada | null>;

  abstract crear(pausa: PausaAdministrativa): Promise<PausaAdministrativa>;

  abstract listarPorUsuario(
    idUsuario: string,
    fechaConsulta: Date,
  ): Promise<PausaAdministrativa[]>;

  abstract anular(
    idUsuario: string,
    idPausa: string,
  ): Promise<PausaAdministrativa | null>;

  abstract listarPausasAdministrativas(): Promise<PausaAdministrativa[]>;
}
