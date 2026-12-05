import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  DiarioAdministrativoRepository,
  EntradaDiarioAdministrativo,
  PaginaDiario,
} from '../../domain/repositories/diario-administrativo.repository';

@Injectable()
export class PrismaDiarioAdministrativoRepository implements DiarioAdministrativoRepository {
  async buscarParticipante(tx: Prisma.TransactionClient, codigo: string) {
    const [fila] = await tx.$queryRaw<
      { id_participante: string; consentimiento_vigente: boolean }[]
    >`
      SELECT s.id_usuario AS id_participante,
             diario.consentimiento_vigente(s.id_usuario) AS consentimiento_vigente
      FROM administrativo.seudonimos_participante s
      JOIN usuario.usuarios u ON u.id_usuario = s.id_usuario
      WHERE s.codigo_participante = ${codigo} AND u.rol = 'ESTUDIANTE'
    `;
    return fila
      ? {
          idParticipante: fila.id_participante,
          consentimientoVigente: fila.consentimiento_vigente,
        }
      : null;
  }

  async listar(
    tx: Prisma.TransactionClient,
    codigo: string,
    { offset, limit }: PaginaDiario,
  ) {
    const filas = await tx.$queryRaw<
      (Omit<EntradaDiarioAdministrativo, 'fecha_hora_registro'> & {
        fecha_hora_registro: Date;
      })[]
    >`
      SELECT id_entrada, estado_emocional, codigo_estado, nivel_deseo_consumo,
             deseo_no_seguro, fecha_hora_registro, contenido_texto, conteo_palabras
      FROM diario.vw_entradas_administrativo
      WHERE codigo_participante = ${codigo}
      ORDER BY fecha_hora_registro DESC, id_entrada DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
    const [{ total }] = await tx.$queryRaw<{ total: number }[]>`
      SELECT count(*)::integer AS total
      FROM diario.vw_entradas_administrativo
      WHERE codigo_participante = ${codigo}
    `;
    return {
      items: filas.map((fila) => ({
        id_entrada: fila.id_entrada,
        estado_emocional: fila.estado_emocional,
        codigo_estado: fila.codigo_estado,
        nivel_deseo_consumo: fila.nivel_deseo_consumo,
        deseo_no_seguro: fila.deseo_no_seguro,
        fecha_hora_registro: fila.fecha_hora_registro.toISOString(),
        contenido_texto: fila.contenido_texto,
        conteo_palabras: fila.conteo_palabras,
      })),
      total,
    };
  }
}
