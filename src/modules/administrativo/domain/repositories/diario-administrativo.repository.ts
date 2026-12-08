import type { Prisma } from '@prisma/client';

export interface PaginaDiario {
  offset: number;
  limit: number;
}

/**
 * Filtros opcionales de la consulta administrativa (RF-48). Las fechas son
 * días de Colombia (`YYYY-MM-DD`, ambos extremos incluidos) y `null` significa
 * «sin filtro»; esta misma forma queda en el detalle de la auditoría.
 */
export interface FiltrosDiario {
  fecha_inicio: string | null;
  fecha_fin: string | null;
  codigo_estado: string | null;
}

export type ConsultaEntradasDiario = PaginaDiario & FiltrosDiario;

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
  /** Si el código existe en alguna versión del catálogo de estados emocionales. */
  abstract existeEstado(
    tx: Prisma.TransactionClient,
    codigoEstado: string,
  ): Promise<boolean>;

  abstract buscarParticipante(
    tx: Prisma.TransactionClient,
    codigo: string,
  ): Promise<{ idParticipante: string; consentimientoVigente: boolean } | null>;

  /** `total` cuenta el mismo conjunto filtrado que se pagina. */
  abstract listar(
    tx: Prisma.TransactionClient,
    codigo: string,
    consulta: ConsultaEntradasDiario,
  ): Promise<Pick<ConsultaDiarioAdministrativo, 'items' | 'total'>>;
}
