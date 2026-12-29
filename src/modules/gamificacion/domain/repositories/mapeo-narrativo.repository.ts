import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import type {
  ContextoMapeo,
  PropuestaMapeo,
} from '../policies/mapeo-narrativo.policy';

export abstract class MapeoNarrativoRepository {
  abstract consultar(): Promise<ContextoMapeo>;
  abstract aplicar(
    propuesta: PropuestaMapeo,
    actor?: ActorAuditoria,
  ): Promise<ContextoMapeo>;
}
