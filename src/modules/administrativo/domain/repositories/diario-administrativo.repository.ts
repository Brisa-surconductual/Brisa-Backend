import type { Prisma } from '@prisma/client';

export interface PaginaDiario {
  offset: number;
  limit: number;
}

export interface EntradaDiarioAdministrativo {
  id_entrada: string;
  estado_emocional: string;
  codigo_estado: string;
  nivel_deseo_consumo: number | null;
  deseo_no_seguro: boolean;
  fecha_hora_registro: string;
  contenido_texto: string;
  conteo_palabras: number;
}

export interface ConsultaDiarioAdministrativo extends PaginaDiario {
  codigo_participante: string;
  items: EntradaDiarioAdministrativo[];
  total: number;
}

export abstract class DiarioAdministrativoRepository {
  abstract buscarParticipante(
    tx: Prisma.TransactionClient,
    codigo: string,
  ): Promise<{ idParticipante: string; consentimientoVigente: boolean } | null>;

  abstract listar(
    tx: Prisma.TransactionClient,
    codigo: string,
    pagina: PaginaDiario,
  ): Promise<Pick<ConsultaDiarioAdministrativo, 'items' | 'total'>>;
}
