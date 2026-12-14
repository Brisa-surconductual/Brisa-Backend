import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import type { MensajeBanco } from '../domain/mensajes.types';
import {
  BancoMensajesRepository,
  type CambioMensaje,
  type FiltroMensajes,
  type ListaTerminos,
} from '../domain/repositories/banco-mensajes.repository';
import { normalizarTexto } from '../domain/policies/terminos.policy';

interface FilaMensaje {
  id_mensaje: string;
  tipo: MensajeBanco['tipo'];
  contenido: string;
  estado: MensajeBanco['estado'];
  momentos: MensajeBanco['momentos'];
  validado_en: Date | null;
  creado_en: Date;
  actualizado_en: Date;
}

const COLUMNAS = `id_mensaje, tipo::text AS tipo, contenido, estado::text AS estado,
  momentos::text[] AS momentos, validado_en, creado_en, actualizado_en`;

function aMensaje(fila: FilaMensaje): MensajeBanco {
  return {
    idMensaje: fila.id_mensaje,
    tipo: fila.tipo,
    contenido: fila.contenido,
    estado: fila.estado,
    momentos: fila.momentos,
    validadoEn: fila.validado_en,
    creadoEn: fila.creado_en,
    actualizadoEn: fila.actualizado_en,
  };
}

@Injectable()
export class PrismaBancoMensajesRepository implements BancoMensajesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listar({ tipo, estado, offset, limit }: FiltroMensajes) {
    const filtroTipo = tipo ?? null;
    const filtroEstado = estado ?? null;
    const donde = `WHERE ($1::text IS NULL OR tipo::text = $1)
      AND ($2::text IS NULL OR estado::text = $2)`;
    const filas = await this.prisma.$queryRawUnsafe<FilaMensaje[]>(
      `SELECT ${COLUMNAS} FROM notificaciones.mensajes_notificacion ${donde}
       ORDER BY creado_en DESC, id_mensaje LIMIT $3::int OFFSET $4::bigint`,
      filtroTipo,
      filtroEstado,
      limit,
      offset,
    );
    const [{ total }] = await this.prisma.$queryRawUnsafe<{ total: number }[]>(
      `SELECT count(*)::int AS total
       FROM notificaciones.mensajes_notificacion ${donde}`,
      filtroTipo,
      filtroEstado,
    );
    return { items: filas.map(aMensaje), total };
  }

  async crear(actor: string, nuevo: CambioMensaje): Promise<MensajeBanco> {
    const [fila] = await this.prisma.$queryRawUnsafe<FilaMensaje[]>(
      `INSERT INTO notificaciones.mensajes_notificacion
         (tipo, contenido, estado, momentos, validado_en, creado_por, actualizado_por)
       VALUES ($1::notificaciones.tipo_mensaje_enum, $2,
         $3::notificaciones.estado_mensaje_enum,
         $4::text[]::notificaciones.momento_entrega_enum[],
         $5::timestamptz, $6::uuid, $6::uuid)
       RETURNING ${COLUMNAS}`,
      nuevo.tipo,
      nuevo.contenido,
      nuevo.estado,
      nuevo.momentos,
      nuevo.validadoEn,
      actor,
    );
    return aMensaje(fila);
  }

  async modificar(
    actor: string,
    id: string,
    decidir: (a: MensajeBanco, t: string[] | null) => CambioMensaje,
  ): Promise<MensajeBanco | null> {
    return await this.prisma.$transaction(async (tx) => {
      // Primero la lista y luego el mensaje: mismo orden en toda escritura.
      const configuracion = await tx.$queryRaw<unknown[]>`
        SELECT unica FROM notificaciones.configuracion_terminos FOR SHARE`;
      const terminos = await tx.$queryRaw<{ termino: string }[]>`
        SELECT termino FROM notificaciones.terminos_restringidos
        ORDER BY posicion`;
      const [actual] = await tx.$queryRawUnsafe<FilaMensaje[]>(
        `SELECT ${COLUMNAS} FROM notificaciones.mensajes_notificacion
         WHERE id_mensaje = $1::uuid FOR UPDATE`,
        id,
      );
      if (!actual) return null;

      const cambio = decidir(
        aMensaje(actual),
        configuracion.length > 0 ? terminos.map((t) => t.termino) : null,
      );
      const [fila] = await tx.$queryRawUnsafe<FilaMensaje[]>(
        `UPDATE notificaciones.mensajes_notificacion SET
           tipo = $2::notificaciones.tipo_mensaje_enum,
           contenido = $3,
           estado = $4::notificaciones.estado_mensaje_enum,
           momentos = $5::text[]::notificaciones.momento_entrega_enum[],
           validado_en = $6::timestamptz,
           actualizado_en = clock_timestamp(),
           actualizado_por = $7::uuid
         WHERE id_mensaje = $1::uuid
         RETURNING ${COLUMNAS}`,
        id,
        cambio.tipo,
        cambio.contenido,
        cambio.estado,
        cambio.momentos,
        cambio.validadoEn,
        actor,
      );
      return aMensaje(fila);
    });
  }

  async obtenerTerminos(): Promise<ListaTerminos | null> {
    const [configuracion] = await this.prisma.$queryRaw<
      { actualizado_en: Date }[]
    >`SELECT actualizado_en FROM notificaciones.configuracion_terminos`;
    if (!configuracion) return null;
    const filas = await this.prisma.$queryRaw<{ termino: string }[]>`
      SELECT termino FROM notificaciones.terminos_restringidos
      ORDER BY posicion`;
    return {
      terminos: filas.map((f) => f.termino),
      actualizadoEn: configuracion.actualizado_en,
    };
  }

  async reemplazarTerminos(actor: string, terminos: string[]) {
    return await this.prisma.$transaction(async (tx) => {
      // Este UPDATE bloquea las activaciones hasta que la lista quede escrita.
      const [configuracion] = await tx.$queryRaw<{ actualizado_en: Date }[]>`
        UPDATE notificaciones.configuracion_terminos
        SET actualizado_en = clock_timestamp(), actualizado_por = ${actor}::uuid
        RETURNING actualizado_en`;
      const anteriores = await tx.$queryRaw<{ termino: string }[]>`
        SELECT termino FROM notificaciones.terminos_restringidos`;
      await tx.$executeRaw`DELETE FROM notificaciones.terminos_restringidos`;
      await tx.$executeRaw`
        INSERT INTO notificaciones.terminos_restringidos
          (normalizado, termino, posicion)
        SELECT * FROM unnest(
          ${terminos.map(normalizarTexto)}::text[],
          ${terminos}::text[]
        ) WITH ORDINALITY`;
      const activos = await tx.$queryRawUnsafe<FilaMensaje[]>(
        `SELECT ${COLUMNAS} FROM notificaciones.mensajes_notificacion
         WHERE estado = 'ACTIVO' ORDER BY creado_en`,
      );
      return {
        anteriores: anteriores.map((f) => f.termino),
        actualizadoEn: configuracion.actualizado_en,
        activos: activos.map(aMensaje),
      };
    });
  }
}
