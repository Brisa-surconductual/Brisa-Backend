/** Resolución para el avance narrativo. La semana iniciada conserva su capítulo. */
export abstract class ConsultaMapeoNarrativoPort {
  abstract resolver(
    idUnidad: string,
    idUsuario: string,
  ): Promise<string | null>;
}
