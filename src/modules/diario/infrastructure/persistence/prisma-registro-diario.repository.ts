import { RegistroDiarioNoDisponibleException } from '../../application/ports/fallos-persistencia-diario';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  RegistroDiarioException,
  type CodigoRegistroDiario,
} from '../../application/exceptions/registro-diario.exception';
import { RegistroDiarioRepository } from '../../domain/repositories/registro-diario.repository';
import type {
  CatalogoEstadosEmocionales,
  ConfiguracionDiario,
  EntradaDiarioRegistrada,
  EstadoEmocionalDiario,
  NuevaEntradaDiario,
} from '../../domain/results/registro-diario';

type FilaRegistro = {
  id_entrada: string | null;
  fecha_hora_registro: Date | null;
  palabras: number | null;
  limite: number | null;
};

const ERROR_POR_SQLSTATE = new Map<string, CodigoRegistroDiario>([
  ['DR001', 'DIARIO_CONSENTIMIENTO_NO_VIGENTE'],
  ['DR002', 'DIARIO_ESTADO_EMOCIONAL_INVALIDO'],
  ['DR006', 'DIARIO_CATALOGO_NO_VIGENTE'],
  ['DR009', 'DIARIO_SUGERENCIA_INVALIDA'],
  ['23514', 'DIARIO_DESEO_INVALIDO'],
]);

@Injectable()
export class PrismaRegistroDiarioRepository implements RegistroDiarioRepository {
  constructor(private readonly prisma: PrismaService) {}

  async configuracion(idUsuario: string): Promise<ConfiguracionDiario> {
    const [configuracion] = await this
      .consultar<ConfiguracionDiario>(Prisma.sql`
      SELECT diario.parametro_entero('limite_palabras') AS limite_palabras,
        diario.parametro_entero('tamano_pagina') AS tamano_pagina,
        diario.parametro_entero('tamano_pagina_maximo') AS tamano_pagina_maximo,
        diario.parametro_entero('max_guias_visualizar') AS max_guias_visualizar,
        diario.parametro_entero('nube_max_seleccion') AS nube_max_seleccion
      WHERE diario.consentimiento_vigente(${idUsuario}::uuid)
    `);
    if (!configuracion) {
      throw new RegistroDiarioException('DIARIO_CONSENTIMIENTO_NO_VIGENTE');
    }
    return configuracion;
  }

  async catalogo(idUsuario: string): Promise<CatalogoEstadosEmocionales> {
    const [fila] = await this.consultar<{
      autorizado: boolean;
      version: number | null;
      items: EstadoEmocionalDiario[];
    }>(Prisma.sql`
      WITH permiso AS (SELECT diario.consentimiento_vigente(${idUsuario}::uuid) AS autorizado)
      SELECT p.autorizado, min(e.version_catalogo) AS version,
        COALESCE(jsonb_agg(jsonb_build_object(
          'codigo_estado', e.codigo_estado, 'etiqueta', e.etiqueta, 'orden', e.orden
        ) ORDER BY e.orden) FILTER (WHERE e.codigo_estado IS NOT NULL), '[]'::jsonb) AS items
      FROM permiso p
      LEFT JOIN diario.vw_estados_emocionales_vigentes e ON p.autorizado
      GROUP BY p.autorizado
    `);
    if (!fila.autorizado) {
      throw new RegistroDiarioException('DIARIO_CONSENTIMIENTO_NO_VIGENTE');
    }
    if (fila.version === null) {
      throw new RegistroDiarioNoDisponibleException(
        'DIARIO_CATALOGO_NO_VIGENTE',
        undefined,
      );
    }
    return { version: fila.version, items: fila.items };
  }

  async registrar(
    idUsuario: string,
    entrada: NuevaEntradaDiario,
  ): Promise<EntradaDiarioRegistrada> {
    // La llamada se ejecuta como una única transacción de PostgreSQL.
    const [fila] = await this.consultar<FilaRegistro>(Prisma.sql`
      SELECT id_entrada, fecha_hora_registro, palabras, limite
      FROM diario.registrar_entrada(
        ${idUsuario}::uuid, ${entrada.contenido_texto}::text, ${entrada.codigo_estado}::varchar,
        ${entrada.nivel_deseo_consumo}::smallint, ${entrada.deseo_no_seguro}::boolean,
        ${entrada.id_sugerencia}::uuid, ${entrada.conteo_cliente_palabras}::integer
      )
    `);
    if (fila?.id_entrada && fila.fecha_hora_registro) {
      return {
        id_entrada: fila.id_entrada,
        fecha_hora_registro: fila.fecha_hora_registro.toISOString(),
      };
    }
    if (fila && fila.palabras !== null && fila.limite !== null) {
      throw new RegistroDiarioException('DIARIO_TEXTO_FUERA_DE_LIMITE', {
        palabras: fila.palabras,
        limite: fila.limite,
      });
    }
    throw new RegistroDiarioNoDisponibleException(
      'DIARIO_NO_DISPONIBLE',
      undefined,
    );
  }

  private async consultar<T>(consulta: Prisma.Sql): Promise<T[]> {
    try {
      return await this.prisma.$queryRaw<T[]>(consulta);
    } catch (cause) {
      let codigo: CodigoRegistroDiario = 'DIARIO_NO_DISPONIBLE';
      if (
        cause instanceof Prisma.PrismaClientKnownRequestError &&
        cause.code === 'P2010'
      ) {
        const adaptador = cause.meta?.driverAdapterError as
          { cause?: { originalCode?: unknown } } | undefined;
        const estado = adaptador?.cause?.originalCode ?? cause.meta?.code;
        if (typeof estado === 'string')
          codigo = ERROR_POR_SQLSTATE.get(estado) ?? codigo;
      }
      if (
        codigo === 'DIARIO_NO_DISPONIBLE' ||
        codigo === 'DIARIO_CATALOGO_NO_VIGENTE'
      ) {
        throw new RegistroDiarioNoDisponibleException(codigo, cause);
      }
      throw new RegistroDiarioException(codigo, undefined, { cause });
    }
  }
}
