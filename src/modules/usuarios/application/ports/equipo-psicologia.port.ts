export interface IntegranteEquipoPsicologia {
  idUsuario: string;
  rol: 'ADMINISTRATIVO' | 'COORDINADOR_PSI';
}

/** Cuentas activas del equipo de psicología (ADMINISTRATIVO y COORDINADOR_PSI). */
export abstract class EquipoPsicologiaPort {
  abstract listarActivos(): Promise<IntegranteEquipoPsicologia[]>;
}
