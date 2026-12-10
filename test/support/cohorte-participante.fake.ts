import {
  CohorteParticipantePort,
  type CohorteParticipante,
} from '../../src/shared/application/ports/cohorte-participante.port';

/** Puerto en memoria: se indexa por `id_usuario` y por código a la vez. */
export class CohorteParticipanteEnMemoria extends CohorteParticipantePort {
  readonly consultas: string[][] = [];

  constructor(
    private readonly cohortes: Record<string, CohorteParticipante> = {},
  ) {
    super();
  }

  porIdsUsuario(ids: readonly string[]) {
    return this.buscar(ids);
  }

  porCodigos(codigos: readonly string[]) {
    return this.buscar(codigos);
  }

  private buscar(claves: readonly string[]) {
    this.consultas.push([...claves]);
    return Promise.resolve(
      new Map(
        claves
          .filter((clave) => this.cohortes[clave] !== undefined)
          .map((clave) => [clave, this.cohortes[clave]]),
      ),
    );
  }
}
