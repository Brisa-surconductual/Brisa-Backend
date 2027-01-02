import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import type { TipoRecursoBrisa } from '../enums/tipo-recurso-brisa.enum';
import type { EstadoRecursoBrisa } from '../enums/estado-recurso-brisa.enum';
import type { EtapaBrisa } from '../enums/etapa-brisa.enum';
import type { ExpresionBrisa } from '../enums/expresion-brisa.enum';
import type { Pieza, Objetos } from '../policies/recursos-brisa.policy';

export interface VersionPieza {
  id: string;
  numero: number;
  clave: string;
  variantes: Objetos;
  pesoKb: number;
  texto: string | null;
  publicada: boolean;
}

export interface RecursoBrisa {
  id: string;
  tipo: TipoRecursoBrisa;
  etapa: EtapaBrisa | null;
  expresion: ExpresionBrisa | null;
  nombre: string;
  uso: string | null;
  orden: number | null;
  estado: EstadoRecursoBrisa;
  version: VersionPieza | null;
}

export type CambioPieza = 'PUBLICAR' | 'RESTAURAR' | 'ARCHIVAR';

export abstract class RecursosBrisaRepository {
  abstract listar(
    tipo: TipoRecursoBrisa | undefined,
    diseno: boolean,
    etapa?: EtapaBrisa,
  ): Promise<RecursoBrisa[]>;
  abstract versiones(id: string): Promise<RecursoBrisa[]>;
  abstract crearVersion(
    actor: ActorAuditoria,
    pieza: Pieza,
    clave: string,
    variantes: Objetos,
    pesoKb: number,
  ): Promise<RecursoBrisa>;
  abstract cambiar(
    actor: ActorAuditoria,
    id: string,
    accion: CambioPieza,
    version?: number,
  ): Promise<RecursoBrisa>;
}
