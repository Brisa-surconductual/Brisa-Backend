import type { RegistroLogro } from '../../domain/repositories/catalogo-logros.repository';

/** RF-110 consulta el catálogo vigente sin modificar el perfil del estudiante. */
export abstract class ConsultaLogrosNarrativosPort {
  abstract activos(): Promise<RegistroLogro[]>;
}
