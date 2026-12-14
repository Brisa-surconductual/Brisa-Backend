import type { Prisma } from '@prisma/client';
import type { CalculoAdherencia } from '../../application/ports/adherencia.repository';
import {
  VERSION_ADHERENCIA,
  VERSION_DIARIO,
  VERSION_SESIONES,
} from '../../domain/adherencia/adherencia.calculadores';

export type FuenteAdherencia =
  | 'NUEVA_SESION_CHAT'
  | 'NUEVA_ENTRADA_DIARIO'
  | 'RECALCULO_PROGRAMADO'
  | 'CIERRE_UNIDAD';

type IndicadorAdherencia =
  'ADHERENCIA_SESIONES' | 'USO_DIARIO' | 'ADHERENCIA_GLOBAL';

export async function marcarAdherencia(
  tx: Prisma.TransactionClient,
  idUsuario: string,
  indicador: IndicadorAdherencia,
  estado: 'ACTUALIZADO' | 'DESACTUALIZADO' | 'ERROR_CALCULO',
  error?: string,
): Promise<void> {
  await tx.$executeRaw`
    SELECT seguimiento.fn_marcar_indicadores(${idUsuario}::uuid,
      ARRAY[${indicador}::seguimiento.indicador_enum], ${estado}::seguimiento.estado_indicador_enum, ${error ?? null}::text)`;
}

export async function guardarAdherencia(
  tx: Prisma.TransactionClient,
  idUsuario: string,
  ahora: Date,
  fuente: FuenteAdherencia,
  calculo: CalculoAdherencia,
): Promise<void> {
  const modificadas: string[] = [];
  const definitivas = new Set(
    (
      await tx.adherencia_global.findMany({
        where: { id_usuario: idUsuario, tipo_valor: 'DEFINITIVO' },
        select: { id_unidad_temporal: true },
      })
    ).map((u) => u.id_unidad_temporal),
  );
  for (const unidad of calculo.unidades) {
    if (definitivas.has(unidad.idUnidad)) continue;
    const llave = {
      id_usuario: idUsuario,
      id_unidad_temporal: unidad.idUnidad,
    };
    const where = { id_usuario_id_unidad_temporal: llave };
    if (unidad.sesiones) {
      const { componente, ...recuento } = unidad.sesiones;
      const campos = {
        ...recuento,
        porcentaje: componente.valor,
        estado_calculo:
          componente.valor === null
            ? ('NO_CALCULADA' as const)
            : ('CALCULADA' as const),
        causa: componente.causa ?? null,
        fecha_calculo: ahora,
        timestamp_calculo: ahora,
        version_regla: VERSION_SESIONES,
        parametros_usados: {},
        referencia_datos_fuente: { unidad: unidad.idUnidad },
      };
      await tx.adherencia_sesiones.upsert({
        where,
        create: { ...llave, ...campos },
        update: campos,
      });
    }
    if (unidad.diario) {
      const { componente, ...metrica } = unidad.diario;
      const campos = {
        ...metrica,
        porcentaje: componente.valor,
        estado_calculo: 'CALCULADA' as const,
        causa: null,
        timestamp_calculo: ahora,
        version_regla: VERSION_DIARIO,
        parametros_usados: {
          REFERENCIA_CUMPLIMIENTO_DIARIO: calculo.referenciaDiario,
        },
        referencia_datos_fuente: { unidad: unidad.idUnidad, rf: 'RF-50' },
      };
      await tx.uso_diario.upsert({
        where,
        create: { ...llave, ...campos },
        update: campos,
      });
    }
    const { chat, diario, gamificacion, notificaciones } = unidad.componentes;
    const campos = {
      indice: unidad.global.indice_adherencia_global,
      causa_indice: unidad.global.causa,
      componente_chat: chat.valor,
      causa_chat: chat.causa ?? null,
      componente_diario: diario.valor,
      causa_diario: diario.causa ?? null,
      componente_gamificacion: gamificacion.valor,
      causa_gamificacion: gamificacion.causa ?? null,
      componente_notificaciones: notificaciones.valor,
      causa_notificaciones: notificaciones.causa ?? null,
      pesos_efectivos: unidad.global.pesos_efectivos,
      observacion: unidad.global.observacion_calculo,
      tipo_valor: unidad.tipoValor,
      version_regla: VERSION_ADHERENCIA,
      parametros_usados: { PESOS_ADHERENCIA: calculo.pesos },
      referencia_datos_fuente: { unidad: unidad.idUnidad },
      timestamp_calculo: ahora,
    };
    await tx.adherencia_global.upsert({
      where,
      create: { ...llave, ...campos },
      update: campos,
    });
    modificadas.push(unidad.idUnidad);
  }
  if (calculo.unidades.length === 0) return;
  await marcarAdherencia(
    tx,
    idUsuario,
    'ADHERENCIA_SESIONES',
    calculo.chatPendiente ? 'DESACTUALIZADO' : 'ACTUALIZADO',
  );
  await marcarAdherencia(
    tx,
    idUsuario,
    'USO_DIARIO',
    calculo.diarioDesactualizado ? 'DESACTUALIZADO' : 'ACTUALIZADO',
  );
  await marcarAdherencia(
    tx,
    idUsuario,
    'ADHERENCIA_GLOBAL',
    calculo.chatPendiente || calculo.reintentar
      ? 'DESACTUALIZADO'
      : 'ACTUALIZADO',
  );
  const evidencia = JSON.stringify([
    {
      indicador: 'ADHERENCIA_SESIONES',
      version: VERSION_SESIONES,
      pendiente: calculo.chatPendiente,
    },
    {
      indicador: 'USO_DIARIO',
      version: VERSION_DIARIO,
      desactualizado: calculo.diarioDesactualizado,
    },
    {
      indicador: 'ADHERENCIA_GLOBAL',
      version: VERSION_ADHERENCIA,
      unidades: modificadas,
    },
  ]);
  await tx.$executeRaw`
    SELECT seguimiento.fn_registrar_bitacora('RECALCULO', ${idUsuario}::uuid,
      ${fuente}::seguimiento.fuente_evento_enum, NULL, ${evidencia}::jsonb, 'EXITOSO', 0)`;
}
