export interface EstudianteProgramado {
  idUsuario: string;
  /** Ya procesado con éxito en la fecha: RF-75 lo omite. */
  yaProcesado: boolean;
}

export interface ResumenProceso {
  fechaEjecucion: string;
  usuariosProcesados: number;
  usuariosOmitidos: number;
  usuariosFallidos: number;
  sesionesAbandonadas: number;
  eventosReintentados: number;
  unidadesCerradas: number;
  /** Pasos generales que fallaron, sin datos personales. */
  pasosFallidos: string[];
  duracionMs: number;
}

export interface EstadoRecalculoUsuarios {
  /** Con un trabajo aún sin terminar. */
  pendientes: string[];
  /** Con un último trabajo que terminó con error. */
  fallidos: string[];
}

export abstract class ProcesoProgramadoRepository {
  /** Marca FALLIDA la ejecución EN_CURSO que dejó de avanzar. */
  abstract liberarColgadas(sinAvanceMs: number): Promise<number>;
  /** `null` cuando ya hay otra ejecución en curso. */
  abstract iniciar(fecha: string): Promise<string | null>;
  abstract completadaEn(fecha: string): Promise<boolean>;
  /** Hubo una ejecución ese día y ninguna llegó a completarse. */
  abstract interrumpidaEn(fecha: string): Promise<boolean>;
  abstract estadoRecalculo(
    idsUsuario: string[],
  ): Promise<EstadoRecalculoUsuarios>;
  /** Estudiantes activos con cronograma activo, paginados por identificador. */
  abstract listarEstudiantes(
    fecha: string,
    cursor: string | null,
    limite: number,
  ): Promise<EstudianteProgramado[]>;
  abstract tieneCierresPendientes(idUsuario: string): Promise<boolean>;
  abstract encolar(idUsuario: string, conCierre: boolean): Promise<void>;
  abstract registrarUsuario(
    idEjecucion: string,
    idUsuario: string,
    fecha: string,
    error: string | null,
  ): Promise<void>;
  /** Cierres registrados desde que empezó la ejecución, según la base. */
  abstract contarCierres(idEjecucion: string): Promise<number>;
  abstract finalizar(
    idEjecucion: string,
    estado: 'COMPLETADA' | 'FALLIDA',
    resumen: ResumenProceso,
  ): Promise<void>;
}
