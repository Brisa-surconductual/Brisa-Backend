import { CronogramaUsuario } from '../entities/cronograma-usuario.entity';

export abstract class CronogramaUsuarioRepository {
  abstract buscarPorUsuario(
    idUsuario: string,
  ): Promise<CronogramaUsuario | null>;

  abstract crear(cronogramaUsuario: CronogramaUsuario): Promise<void>;
  // Sin `actualizar`: el cronograma de un estudiante solo cambia con su cohorte
  // (administrativo.fn_alinear_cronograma_participante).
}
