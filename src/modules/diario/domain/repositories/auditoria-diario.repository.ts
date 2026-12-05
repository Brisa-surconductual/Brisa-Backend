export abstract class AuditoriaDiarioRepository {
  abstract registrarIntentoAccesoAjeno(idActor: string): Promise<void>;
}
