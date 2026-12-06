import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { SugerenciasDiarioRepository } from '../../domain/repositories/sugerencias-diario.repository';
import {
  SugerenciaDiarioError,
  type NubeSugeridaDiario,
  type OcurrenciaSugerenciaDiario,
  type RespuestaSugerenciaDiario,
  type SugerenciaRespondidaDiario,
} from '../../domain/results/sugerencia-diario';

type FilaNube = Omit<NubeSugeridaDiario, 'palabras' | 'palabras_detalle'> & {
  palabras: { palabra: string; peso?: number | null }[];
};
type FilaEvaluada =
  | (FilaNube & { motivo_omision: null })
  | { id_sugerencia: null; motivo_omision: string };

@Injectable()
export class PrismaSugerenciasDiarioRepository implements SugerenciasDiarioRepository {
  private readonly logger = new Logger(PrismaSugerenciasDiarioRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async tieneConsentimiento(idUsuario: string): Promise<boolean> {
    const [fila] = await this.prisma.$queryRaw<{ vigente: boolean }[]>`
      SELECT diario.consentimiento_vigente(${idUsuario}::uuid) AS vigente
    `;
    return fila.vigente;
  }

  evaluar(
    idUsuario: string,
    ocurrencias: OcurrenciaSugerenciaDiario[],
    evaluarInactividad: boolean,
    ahora: Date,
  ): Promise<NubeSugeridaDiario | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(49, hashtext(${idUsuario}::text))`;
      const [ultima] = await tx.$queryRaw<{ fecha: Date | null }[]>`
        SELECT max(coalesce(ocurrencias_evaluadas_hasta, fecha_mostrada)) AS fecha
        FROM diario.sugerencias_registro WHERE id_usuario = ${idUsuario}::uuid
      `;

      const inactividad = evaluarInactividad
        ? await this.detectarInactividad(tx, idUsuario, ahora)
        : null;
      const candidatas = inactividad
        ? [...ocurrencias, inactividad]
        : ocurrencias;
      // Las señales anteriores que ya se vieron juntas no desplazan la nube al recargar.
      const evaluadasHasta = new Date(
        Math.max(...candidatas.map(({ fecha }) => fecha.getTime()), 0),
      );
      for (const candidata of candidatas) {
        if (ultima.fecha && candidata.fecha <= ultima.fecha) continue;
        const [fila] = await tx.$queryRaw<FilaEvaluada[]>`
          SELECT * FROM diario.generar_sugerencia(
            ${idUsuario}::uuid, ${candidata.evento}::diario.evento_activacion_enum,
            ${candidata.clave}::text, ${evaluadasHasta}::timestamptz
          )
        `;
        if (fila.motivo_omision === null) return this.aNube(fila);
        if (fila.motivo_omision === 'OCURRENCIA_YA_RESPONDIDA') continue;
        if (fila.motivo_omision === 'SIN_CONSENTIMIENTO') return null;
        if (
          ['BANCO_NO_VIGENTE', 'BANCO_INSUFICIENTE', 'SIN_MAPEO'].includes(
            fila.motivo_omision,
          )
        ) {
          this.logger.warn(
            `Nube de Diario omitida (${candidata.evento}): ${fila.motivo_omision}.`,
          );
        }
        break;
      }

      const [pendiente] = await tx.$queryRaw<FilaNube[]>`
        SELECT * FROM diario.obtener_sugerencia_pendiente(${idUsuario}::uuid)
      `;
      return pendiente ? this.aNube(pendiente) : null;
    });
  }

  async responder(
    idUsuario: string,
    idSugerencia: string,
    respuesta: RespuestaSugerenciaDiario,
  ): Promise<SugerenciaRespondidaDiario> {
    const palabras =
      respuesta.palabras === null
        ? Prisma.sql`NULL::text[]`
        : Prisma.sql`ARRAY[${Prisma.join(respuesta.palabras)}]::text[]`;
    try {
      const [fila] = await this.prisma.$queryRaw<
        (Omit<SugerenciaRespondidaDiario, 'fecha_respuesta'> & {
          fecha_respuesta: Date;
        })[]
      >`
        SELECT * FROM diario.responder_sugerencia(
          ${idUsuario}::uuid, ${idSugerencia}::uuid,
          ${respuesta.estado}::diario.estado_sugerencia_enum, ${palabras}
        )
      `;
      return { ...fila, fecha_respuesta: fila.fecha_respuesta.toISOString() };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2010'
      ) {
        const detalle = error.meta?.driverAdapterError as
          { cause?: { originalCode?: unknown } } | undefined;
        const codigo = detalle?.cause?.originalCode ?? error.meta?.code;
        if (codigo === 'DR012')
          throw new SugerenciaDiarioError('DIARIO_SUGERENCIA_NO_ENCONTRADA');
        if (codigo === 'DR009')
          throw new SugerenciaDiarioError('DIARIO_SUGERENCIA_INVALIDA');
      }
      throw error;
    }
  }

  private async detectarInactividad(
    tx: Prisma.TransactionClient,
    idUsuario: string,
    ahora: Date,
  ): Promise<OcurrenciaSugerenciaDiario | null> {
    const [fila] = await tx.$queryRaw<{ clave: string; fecha: Date }[]>`
      SELECT d.clave_ocurrencia AS clave,
        (((${ahora}::timestamptz AT TIME ZONE 'America/Bogota')::date - d.dias_inactivo
          + diario.parametro_entero('dias_inactividad_sugerencia'))::timestamp
          AT TIME ZONE 'America/Bogota') AS fecha
      FROM diario.detectar_inactividad(${idUsuario}::uuid, ${ahora}::timestamptz) d
      WHERE d.inactivo
    `;
    return fila ? { ...fila, evento: 'INACTIVIDAD_3_DIAS' } : null;
  }

  private aNube(fila: FilaNube): NubeSugeridaDiario | null {
    if (fila.palabras.length < 8 || fila.palabras.length > 12) {
      this.logger.warn(
        'Nube de Diario omitida por cantidad de palabras inválida.',
      );
      return null;
    }
    return {
      id_sugerencia: fila.id_sugerencia,
      evento_activacion: fila.evento_activacion,
      categoria: fila.categoria,
      palabras: fila.palabras.map(({ palabra }) => palabra),
      palabras_detalle: fila.palabras.map(({ palabra, peso }) => ({
        palabra,
        peso:
          typeof peso === 'number' &&
          Number.isInteger(peso) &&
          peso >= 1 &&
          peso <= 5
            ? peso
            : null,
      })),
      max_seleccion: Math.min(fila.max_seleccion, 3),
    };
  }
}
