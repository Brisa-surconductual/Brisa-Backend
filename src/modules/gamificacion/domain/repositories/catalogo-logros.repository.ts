import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import type { Logro } from '../entities/logro.entity';
import type { LogroVersion } from '../entities/logro-version.entity';
import type { EstadoLogro } from '../enums/estado-logro.enum';
import type { CambioLogro } from '../policies/catalogo-logros.policy';

export interface RegistroLogro {
  logro: Logro;
  version: LogroVersion;
  recurso: string | null;
  clave: string | null;
}

export abstract class CatalogoLogrosRepository {
  abstract listar(estado?: EstadoLogro): Promise<RegistroLogro[]>;
  abstract consultar(id: string, historial: boolean): Promise<RegistroLogro[]>;
  abstract guardar(
    actor: ActorAuditoria,
    cambio: CambioLogro,
    id?: string,
  ): Promise<RegistroLogro>;
}
