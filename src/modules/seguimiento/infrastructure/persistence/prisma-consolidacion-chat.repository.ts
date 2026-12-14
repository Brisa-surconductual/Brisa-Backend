import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { ModalidadConversacional } from '../../../chat/domain/enums/modalidad-conversacional-enum';
import {
  ConsolidacionChatPort,
  type ConsolidacionChatTransaccion,
} from '../../application/ports/consolidacion-chat.port';
import {
  estadoDeCierre,
  type ResultadoConsolidacion,
  SesionConsolidable,
  SolicitudConsolidacion,
} from '../../domain/consolidacion-chat';
import { PrismaEfectosConsolidacionChat } from './prisma-efectos-consolidacion-chat';

interface FilaResultado {
  r_tipo_sesion: ResultadoConsolidacion['tipo_sesion'];
  r_estado_cierre: ResultadoConsolidacion['estado_cierre'];
  r_variables_nuevas: number;
  r_resultado: ResultadoConsolidacion['resultado'];
  fecha: Date;
}

function llaveVariable(fila: {
  id_interaccion: string;
  indice_elemento: number;
}): string {
  return `${fila.id_interaccion}/${fila.indice_elemento}`;
}

@Injectable()
export class PrismaConsolidacionChatRepository extends ConsolidacionChatPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  ejecutar<T>(
    operacion: (tx: ConsolidacionChatTransaccion) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) => {
      const efectos = new PrismaEfectosConsolidacionChat(tx);
      return operacion({
        guardar: (sesion) => this.guardar(tx, sesion),
        deteccion: efectos,
        recalculo: efectos,
        registrarBitacora: (solicitud, resultado) =>
          efectos.registrarBitacora(solicitud, resultado),
        quitarPendiente: (solicitud) => efectos.quitarPendiente(solicitud),
      });
    });
  }

  async dejarPendiente(
    solicitud: SolicitudConsolidacion,
    resultado: ResultadoConsolidacion,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO seguimiento.consolidaciones_chat_pendientes (id_sesion, origen, solicitud, proximo_barrido)
        VALUES (${solicitud.id_sesion}::uuid, ${solicitud.origen}::seguimiento.origen_consolidacion_enum,
          ${JSON.stringify(solicitud)}::jsonb, now() + interval '1 hour')
        ON CONFLICT (id_sesion, origen) DO UPDATE SET proximo_barrido = EXCLUDED.proximo_barrido`;
      await new PrismaEfectosConsolidacionChat(tx).registrarBitacora(
        solicitud,
        resultado,
      );
    });
  }

  async listarPendientes(
    ahora: Date,
    limite: number,
  ): Promise<SolicitudConsolidacion[]> {
    const filas = await this.prisma.$queryRaw<
      { solicitud: SolicitudConsolidacion }[]
    >`
      SELECT solicitud FROM seguimiento.consolidaciones_chat_pendientes
      WHERE proximo_barrido <= ${ahora} ORDER BY proximo_barrido, id_sesion LIMIT ${limite}`;
    return filas.map((fila) => fila.solicitud);
  }

  async excluirAbandonosProcesados(idsSesion: string[]): Promise<Set<string>> {
    const filas = await this.prisma.$queryRaw<{ id_sesion: string }[]>`
      SELECT id_sesion FROM seguimiento.sesiones_chat
      WHERE id_sesion = ANY(${idsSesion}::uuid[]) AND estado_cierre <> 'EN_CURSO'
      UNION
      SELECT id_sesion FROM seguimiento.consolidaciones_chat_pendientes
      WHERE origen = 'ABANDONO' AND id_sesion = ANY(${idsSesion}::uuid[])`;
    return new Set(filas.map((fila) => fila.id_sesion));
  }

  async obtenerHorasAbandono(): Promise<number> {
    const [fila] = await this.prisma.$queryRaw<{ horas: number }[]>`
      SELECT (valor #>> '{}')::integer AS horas FROM seguimiento.parametros
      WHERE tipo_parametro = 'HORAS_ABANDONO_SESION'`;
    if (!fila) throw new Error('Falta el parámetro HORAS_ABANDONO_SESION.');
    return fila.horas;
  }

  async retroetiquetarProvisionales(): Promise<void> {
    await this.prisma
      .$queryRaw`SELECT * FROM seguimiento.fn_retroetiquetar_provisionales()`;
  }

  private async guardar(
    tx: Prisma.TransactionClient,
    sesion: SesionConsolidable,
  ) {
    const id = sesion.id_sesion;
    // Serializa también la lectura de variables nuevas que se entregarán a RF-63.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 53))`;
    const anteriores = await tx.$queryRaw<
      { id_interaccion: string; indice_elemento: number }[]
    >`
      SELECT id_interaccion, indice_elemento FROM seguimiento.variables_sesion WHERE id_sesion = ${id}::uuid`;
    const existentes = new Set(anteriores.map(llaveVariable));
    const nuevas = sesion.variables.filter(
      (variable) => !existentes.has(llaveVariable(variable)),
    );
    const tipo = sesion.origen === 'SOS' ? 'SOS' : 'REGULAR';
    const estado = estadoDeCierre(sesion.origen);
    const dependencia =
      sesion.modalidad === ModalidadConversacional.PERSONALIZADA
        ? sesion.tipo_dependencia
        : null;
    const craving =
      sesion.modalidad === ModalidadConversacional.GRUPAL
        ? null
        : sesion.tipo_craving;
    const [fila] = await tx.$queryRaw<FilaResultado[]>`
      SELECT r.*, statement_timestamp() AS fecha
      FROM seguimiento.fn_consolidar_sesion_chat(
        ${id}::uuid, ${sesion.id_usuario}::uuid,
        ${sesion.origen}::seguimiento.origen_consolidacion_enum,
        ${estado}::seguimiento.estado_cierre_sesion_enum, ${tipo}::seguimiento.tipo_sesion_enum,
        ${sesion.modalidad}::chat.modalidad_enum, ${dependencia}::chat.tipo_dependencia_enum,
        ${craving}::chat.tipo_craving_enum, ${sesion.fecha_inicio}::timestamptz,
        ${sesion.fecha_fin}::timestamptz, ${JSON.stringify(nuevas)}::jsonb,
        ${tipo === 'REGULAR' ? sesion.id_unidad_flujo : null}::uuid
      ) r`;
    if (!fila)
      throw new Error('La base no confirmó la consolidación de la sesión.');

    return {
      resultado: {
        id_sesion: id,
        id_usuario: sesion.id_usuario,
        tipo_sesion: fila.r_tipo_sesion,
        estado_cierre: fila.r_estado_cierre,
        variables_nuevas: fila.r_variables_nuevas,
        resultado: fila.r_resultado,
        timestamp: fila.fecha.toISOString(),
      },
      variablesNuevas: nuevas,
    };
  }
}
