import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { UnidadesTemporalesChatPort } from '../../../cronograma/application/ports/unidades-temporales-chat.port';
import { ElementoEtiquetado } from '../../domain/entities/taxonomia/variable-taxonomia.entity';
import { ModalidadConversacional } from '../../domain/enums/modalidad-conversacional-enum';
import {
  TipoCravingClinico,
  TipoDependenciaClinica,
} from '../../domain/enums/perfil-clinico.enum';
import { EstadoEtiquetado } from '../../domain/enums/tipo-valor-variable.enum';
import {
  type VariableEtiquetadaPersistida,
  type IdentidadSesionSeguimiento,
  type SesionParaSeguimiento,
  VariablesEtiquetadasRepository,
} from '../../domain/repositories/variables-etiquetadas.repository';

interface FilaVariableEtiquetada {
  id_interaccion: string;
  id_sesion: string;
  id_usuario: string;
  id_nodo: string;
  id_variable: string;
  codigo_variable: string;
  valor: unknown;
  elementos: ElementoEtiquetado[];
  modalidad: string;
  tipo_dependencia: string | null;
  tipo_craving: string | null;
  estado_etiquetado: string;
  version_taxonomia: string;
  secuencia: number;
  timestamp_interaccion: Date;
  fecha_creacion_origen: Date;
}

/** RF-30B → RF-53: lectura de `chat.variables_etiquetadas`. */
@Injectable()
export class PrismaVariablesEtiquetadasRepository implements VariablesEtiquetadasRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cronograma: UnidadesTemporalesChatPort,
  ) {}

  async listarPorSesion(
    idSesion: string,
  ): Promise<VariableEtiquetadaPersistida[]> {
    const filas = await this.prisma.$queryRaw<FilaVariableEtiquetada[]>(
      Prisma.sql`
        SELECT v.id_interaccion::text AS id_interaccion, v.id_sesion::text AS id_sesion,
          v.id_usuario::text AS id_usuario, v.id_nodo::text AS id_nodo,
          v.id_variable::text AS id_variable, v.codigo_variable, v.valor, v.elementos,
          v.modalidad::text AS modalidad, v.tipo_dependencia::text AS tipo_dependencia,
          v.tipo_craving::text AS tipo_craving, v.estado_etiquetado::text AS estado_etiquetado,
          v.version_taxonomia, v.secuencia, v.timestamp_interaccion,
          i.fecha_creacion AS fecha_creacion_origen
        FROM chat.variables_etiquetadas v
        JOIN chat.interacciones i ON i.id_interaccion = v.id_interaccion
        WHERE v.id_sesion = ${idSesion}::uuid
        ORDER BY v.secuencia
      `,
    );
    return filas.map((fila) => ({
      idInteraccion: fila.id_interaccion,
      idSesion: fila.id_sesion,
      idUsuario: fila.id_usuario,
      idNodo: fila.id_nodo,
      idVariable: fila.id_variable,
      codigoVariable: fila.codigo_variable,
      valor: fila.valor,
      elementos: fila.elementos,
      modalidad: fila.modalidad as ModalidadConversacional,
      perfil: {
        tipoDependencia: fila.tipo_dependencia as TipoDependenciaClinica | null,
        tipoCraving: fila.tipo_craving as TipoCravingClinico | null,
      },
      estado: fila.estado_etiquetado as EstadoEtiquetado,
      versionTaxonomia: fila.version_taxonomia,
      secuencia: Number(fila.secuencia),
      timestampInteraccion: new Date(fila.timestamp_interaccion),
      fechaCreacionOrigen: fila.fecha_creacion_origen,
    }));
  }

  async obtenerSesion(idSesion: string, idUsuario: string) {
    const [sesion] = await this.prisma.$queryRaw<SesionParaSeguimiento[]>`
      SELECT s.id_sesion, s.id_usuario, s.modalidad_activa::text AS modalidad,
             s.tipo_dependencia::text, s.tipo_craving::text, s.fecha_inicio,
             s.fecha_ultima_interaccion, sos.fecha_cierre AS fecha_fin_sos,
             e.estado_actual::text AS estado, f.id_unidad_temporal AS id_unidad_flujo,
             n.dia_unidad AS dia_nodo_actual
      FROM chat.sesiones s
      JOIN chat.estado_sesiones e USING (id_sesion)
      LEFT JOIN chat.flujo_conversacion f ON f.id_flujo = s.id_flujo_conversacional
      LEFT JOIN chat.nodos n ON n.id_nodo = s.id_nodo_actual
      LEFT JOIN chat.intervenciones_sos sos ON sos.id_sesion_sos = s.id_sesion
      WHERE s.id_sesion = ${idSesion}::uuid AND s.id_usuario = ${idUsuario}::uuid`;
    return sesion ?? null;
  }

  listarCandidatas(
    anterioresA: Date,
    despuesDe: string | null,
    limite: number,
  ) {
    return this.prisma.$queryRaw<IdentidadSesionSeguimiento[]>`
      SELECT s.id_sesion, s.id_usuario
      FROM chat.sesiones s
      JOIN chat.estado_sesiones e USING (id_sesion)
      WHERE e.estado_actual IN ('ACTIVA', 'PAUSADA') AND s.modalidad_activa <> 'SOS'
        AND s.fecha_ultima_interaccion < ${anterioresA}
        AND (${despuesDe}::uuid IS NULL OR s.id_sesion > ${despuesDe}::uuid)
      ORDER BY s.id_sesion LIMIT ${limite}`;
  }

  obtenerAperturaNodo(sesion: SesionParaSeguimiento) {
    if (sesion.id_unidad_flujo === null || sesion.dia_nodo_actual === null)
      return Promise.resolve(null);
    return this.cronograma.aperturaDia(
      sesion.id_usuario,
      sesion.id_unidad_flujo,
      sesion.dia_nodo_actual,
    );
  }
}
