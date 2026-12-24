import type { Prisma } from '@prisma/client';
import type { EnvioPush, ResultadoIntentoEnvio } from '../../domain/push.types';
import type { ParametrosNotificacion } from '../../domain/parametros.types';
import { validarParametro } from '../../domain/policies/parametros.policy';
import {
  diaColombia,
  instanteIntervalo,
  limiteDia,
  ventanaHabilitada,
} from '../../domain/policies/motor-envio.policy';
import { resumenCupoEn } from './cupo-motor';

export interface AutorizacionMotor {
  gestionado: boolean;
  rechazo: ResultadoIntentoEnvio | null;
}

export function resultadoProteccion(
  envio: EnvioPush,
  estado: ResultadoIntentoEnvio['estado'],
  causa: ResultadoIntentoEnvio['causa'],
  proximoIntentoEn: Date | null = null,
): ResultadoIntentoEnvio {
  return {
    estado,
    causa,
    intentos: envio.intentos,
    proximoIntentoEn,
    ultimoError: null,
    entregadoEn: null,
  };
}

/** Se ejecuta con el candado del destinatario, en la conexión del envío. */
export async function autorizarEntregaMotor(
  tx: Prisma.TransactionClient,
  envio: EnvioPush,
  token?: string,
): Promise<AutorizacionMotor> {
  const [fila] = await tx.$queryRaw<
    {
      expira_en: Date;
      estado_entrega: string;
      causa: string | null;
      id_mensaje: string | null;
      tipo_mensaje: string;
      texto: string;
    }[]
  >`
    SELECT m.expira_en,h.estado_entrega::text,h.causa,h.id_mensaje,h.tipo_mensaje::text,h.texto
    FROM notificaciones.motor_envios m JOIN notificaciones.historial h USING(id_notificacion)
    WHERE m.id_notificacion=${envio.idNotificacion}::uuid AND m.id_usuario=${envio.idUsuario}::uuid`;
  const gestionado = !!fila;
  const rechazar = (
    estado: ResultadoIntentoEnvio['estado'],
    causa: ResultadoIntentoEnvio['causa'],
    hasta: Date | null = null,
  ): AutorizacionMotor => ({
    gestionado,
    rechazo: resultadoProteccion(envio, estado, causa, hasta),
  });
  const [preferencia] = await tx.$queryRaw<
    { apagada: boolean }[]
  >`SELECT EXISTS(SELECT 1 FROM notificaciones.preferencias_usuario WHERE id_usuario=${envio.idUsuario}::uuid AND activas=false) AS apagada`;
  const [usuario] = await tx.$queryRaw<
    {
      activo: boolean;
      es_estudiante: boolean;
      graduado: boolean;
      sos_activo: boolean;
    }[]
  >`SELECT activo,es_estudiante,graduado,sos_activo FROM notificaciones.fn_estado_destinatario_motor(${envio.idUsuario}::uuid)`;
  const expira = new Date(
    Math.min(envio.expiraEn.getTime(), fila?.expira_en.getTime() ?? Infinity),
  );
  const revision = () =>
    new Date(Math.min(Date.now() + 15000, expira.getTime()));
  if (usuario?.graduado) return rechazar('CANCELADA', 'GRADUACION_SIMBOLICA');
  if (preferencia.apagada) return rechazar('CANCELADA', 'OPT_OUT_ACTIVO');
  if (Date.now() >= expira.getTime())
    return rechazar('EXPIRADA', 'TTL_EXPIRADO_EN_REINTENTO');
  if (!fila)
    return {
      gestionado,
      rechazo: usuario?.sos_activo
        ? resultadoProteccion(envio, 'PENDIENTE', 'SOS_ACTIVO', revision())
        : null,
    };
  if (fila.estado_entrega !== 'PENDIENTE')
    return rechazar(
      'CANCELADA',
      fila.causa === 'GRADUACION_SIMBOLICA'
        ? 'GRADUACION_SIMBOLICA'
        : 'OPT_OUT_ACTIVO',
    );
  if (!usuario?.activo || !usuario.es_estudiante)
    return rechazar('CANCELADA', 'USUARIO_INACTIVO');
  if (usuario.sos_activo)
    return rechazar('PENDIENTE', 'SOS_ACTIVO', revision());
  const [lease] = await tx.$queryRaw<
    { vigente: boolean }[]
  >`SELECT hasta>clock_timestamp() AS vigente FROM notificaciones.motor_reclamos WHERE id_usuario=${envio.idUsuario}::uuid AND token=${token ?? null}::uuid FOR UPDATE`;
  if (!lease?.vigente)
    return rechazar('PENDIENTE', 'SERVICIO_PUSH_NO_DISPONIBLE', revision());
  let parametros: ParametrosNotificacion;
  try {
    const filas = await tx.$queryRaw<
      { tipo: string; valor: unknown }[]
    >`SELECT tipo,valor FROM notificaciones.parametros_notificacion WHERE tipo IN ('LIMITE_DIARIO','INTERVALO_MINIMO','FRANJAS_HORARIAS') FOR SHARE`;
    const valores = new Map(filas.map((f) => [f.tipo, f.valor]));
    parametros = {
      LIMITE_DIARIO: validarParametro(
        'LIMITE_DIARIO',
        valores.get('LIMITE_DIARIO'),
      ),
      INTERVALO_MINIMO: validarParametro(
        'INTERVALO_MINIMO',
        valores.get('INTERVALO_MINIMO'),
      ),
      FRANJAS_HORARIAS: validarParametro(
        'FRANJAS_HORARIAS',
        valores.get('FRANJAS_HORARIAS'),
      ),
    };
  } catch {
    return rechazar('PENDIENTE', 'FRANJA_HORARIA', revision());
  }
  const ahora = new Date();
  const ventana = ventanaHabilitada(ahora, expira, parametros.FRANJAS_HORARIAS);
  if (!ventana || ventana.fecha > ahora)
    return rechazar('PENDIENTE', 'FRANJA_HORARIA', ventana?.fecha ?? expira);
  const dia = diaColombia(ahora);
  const limite = limiteDia(ahora, parametros);
  const cupo = await resumenCupoEn(
    tx,
    envio.idUsuario,
    dia.inicio,
    dia.fin,
    envio.idNotificacion,
    limite,
  );
  if (cupo.cantidad >= limite)
    return rechazar('PENDIENTE', 'LIMITE_DIARIO', revision());
  const intervalo = instanteIntervalo(cupo.ultimaEntrega, parametros, ahora);
  if (intervalo > ahora)
    return rechazar('PENDIENTE', 'INTERVALO_MINIMO', revision());
  const [mensaje] = await tx.$queryRaw<
    { id_mensaje: string }[]
  >`SELECT id_mensaje FROM notificaciones.mensajes_notificacion
    WHERE id_mensaje=${fila.id_mensaje}::uuid AND tipo::text=${fila.tipo_mensaje} AND estado='ACTIVO' AND validado_en IS NOT NULL
      AND contenido=${fila.texto} AND (${ventana.momento}::notificaciones.momento_entrega_enum=ANY(momentos)
        OR (${ventana.finDeSemana} AND 'FIN_DE_SEMANA'::notificaciones.momento_entrega_enum=ANY(momentos))) FOR SHARE`;
  // RF-95 conserva la selección original. Si deja de ser elegible, no se sustituye el texto histórico.
  if (!mensaje) return rechazar('CANCELADA', 'SIN_MENSAJE_DISPONIBLE');
  if (Date.now() >= expira.getTime())
    return rechazar('EXPIRADA', 'TTL_EXPIRADO_EN_REINTENTO');
  const instante = new Date();
  const actual = ventanaHabilitada(
    instante,
    expira,
    parametros.FRANJAS_HORARIAS,
  );
  if (
    !actual ||
    actual.fecha > instante ||
    actual.momento !== ventana.momento ||
    diaColombia(instante).inicio.getTime() !== dia.inicio.getTime()
  )
    return rechazar('PENDIENTE', 'FRANJA_HORARIA', revision());
  await tx.$executeRaw`UPDATE notificaciones.motor_envios SET reservado_en=clock_timestamp() WHERE id_notificacion=${envio.idNotificacion}::uuid`;
  return { gestionado, rechazo: null };
}
