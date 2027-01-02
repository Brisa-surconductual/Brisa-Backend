import type {
  Archivo,
  Archivos,
} from '../../domain/policies/recursos-brisa.policy';
import type { TipoRecursoBrisa } from '../../domain/enums/tipo-recurso-brisa.enum';

export interface ArchivosValidados {
  principal: Archivo;
  variantes: Record<string, Archivo>;
  lienzo?: string;
  pesoKb: number;
}

export abstract class ValidarArchivosBrisaPort {
  abstract validar(
    tipo: TipoRecursoBrisa,
    archivos: Archivos,
  ): Promise<ArchivosValidados>;
}

export abstract class AlmacenamientoBrisaPort {
  abstract guardar(clave: string, archivo: Archivo): Promise<void>;
  abstract leer(clave: string): Promise<Archivo>;
  abstract eliminar(clave: string): Promise<void>;
  abstract url(clave: string): Promise<string>;
}
