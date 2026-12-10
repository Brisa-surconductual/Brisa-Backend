/** Cohorte de la membresía vigente de un participante. */
export interface CohorteParticipante {
  id_cohorte: string;
  nombre_cohorte: string;
}

/** La misma cohorte para los contratos que responden en camelCase. */
export interface CohorteParticipanteCamelCase {
  idCohorte: string;
  nombreCohorte: string;
}

/**
 * Solo lectura. Vigente: membresía `ACTIVO` o `PENDIENTE_VALIDACION`, sin fecha
 * de retiro, en una cohorte `ACTIVA` y no eliminada. Quien no la tiene no
 * aparece en el mapa.
 */
export abstract class CohorteParticipantePort {
  /** Claves del mapa: los `id_usuario` pedidos. */
  abstract porIdsUsuario(
    idsUsuario: readonly string[],
  ): Promise<ReadonlyMap<string, CohorteParticipante>>;

  /** Claves del mapa: los códigos de participante pedidos (A7). */
  abstract porCodigos(
    codigos: readonly string[],
  ): Promise<ReadonlyMap<string, CohorteParticipante>>;
}

export function cohorteEnCamelCase(
  cohorte: CohorteParticipante | undefined,
): CohorteParticipanteCamelCase | null {
  return cohorte
    ? {
        idCohorte: cohorte.id_cohorte,
        nombreCohorte: cohorte.nombre_cohorte,
      }
    : null;
}
