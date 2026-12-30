import type { Prisma } from '@prisma/client';
import type {
  ActorAuditoria,
  DetalleAuditoria,
} from '../../../../shared/application/ports/auditoria-administrativa.port';
import type { PrismaAuditoriaAdministrativaAdapter } from '../../../../shared/infrastructure/persistence/prisma-auditoria-administrativa.adapter';
import { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';
import { crearRegistroBitacora } from '../../domain/policies/evento-narrativo.policy';

interface CambioBrisa {
  id: string;
  recurso: 'RECURSO_BRISA' | 'TEXTO_BRISA';
  anterior: Record<string, unknown> | null;
  nuevo: Record<string, unknown>;
  detalle: DetalleAuditoria;
}

/** RF-119 y RF-123 se confirman con el cambio, sin copiar el contenido de la pieza. */
export async function registrarGestionBrisa(
  tx: Prisma.TransactionClient,
  auditoria: PrismaAuditoriaAdministrativaAdapter,
  actor: ActorAuditoria,
  cambio: CambioBrisa,
) {
  const { datos } = crearRegistroBitacora({
    tipo_evento: TipoEventoNarrativo.GESTION_RECURSO_BRISA,
    id_usuario: actor.idUsuario,
    id_sesion: actor.idSesionAutenticacion,
    id_recurso_narrativo: cambio.id,
    estado_anterior: cambio.anterior,
    estado_nuevo: cambio.nuevo,
    marca_temporal: new Date().toISOString(),
  });
  await tx.bitacora.create({
    data: {
      id_registro: datos.idRegistro,
      id_usuario: datos.idUsuario,
      id_sesion: datos.idSesion,
      id_recurso_narrativo: datos.idRecursoNarrativo,
      tipo_evento: datos.tipoEvento,
      estado_anterior:
        (datos.estadoAnterior as Prisma.InputJsonObject) ?? undefined,
      estado_nuevo: datos.estadoNuevo as Prisma.InputJsonObject,
      marca_temporal: datos.marcaTemporal,
    },
  });
  await auditoria.registrarEn(tx, {
    actor,
    accion: 'GESTION_CONTENIDO_NARRATIVO',
    recursoAfectado: cambio.recurso,
    idRecurso: cambio.id,
    idParticipante: null,
    estado: 'EXITOSA',
    detalle: cambio.detalle,
  });
}
