import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import type { EstadoCapitulo } from '../enums/estado-capitulo.enum';
import type { Semana } from '../policies/contenido-capitulo.policy';

export interface VersionSemana {
  estado: EstadoCapitulo;
  version: number;
  semana: Semana;
}

export abstract class ContenidoCapituloRepository {
  abstract consultar(id: string): Promise<VersionSemana | null>;
  abstract guardar(
    id: string,
    semana: Semana,
    actor: ActorAuditoria,
  ): Promise<VersionSemana>;
  abstract publicar(id: string, actor: ActorAuditoria): Promise<VersionSemana>;
  abstract inactivar(id: string, actor: ActorAuditoria): Promise<VersionSemana>;
}
