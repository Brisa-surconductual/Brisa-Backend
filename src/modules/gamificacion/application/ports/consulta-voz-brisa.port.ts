import type { TonoVoz } from '../../domain/enums/tono-voz.enum';
import type { ContextoVoz } from '../../domain/repositories/textos-brisa.repository';

/** Consulta de solo lectura para los consumidores de la voz de Brisa. */
export abstract class ConsultaVozBrisaPort {
  abstract resolver(contexto: ContextoVoz): Promise<{
    texto_brisa: string;
    tono: TonoVoz;
    respaldo: boolean;
  }>;
}
