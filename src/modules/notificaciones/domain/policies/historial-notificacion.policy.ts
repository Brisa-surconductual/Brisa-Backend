import type { NuevaNotificacionHistorial } from '../entities/notificacion-historial.entity';
import {
  ESTADOS_CON_CAUSA,
  ESTADOS_INICIALES,
  TRANSICIONES_ESTADO,
  type EstadoEntrega,
} from '../enums/estado-entrega.enum';
import { CAUSA_TTL_SUPERADO } from '../enums/causa-notificacion.enum';
import { EVENTOS_NOTIFICACION } from '../enums/evento-notificacion.enum';
import { HistorialDatosInvalidosException } from '../exceptions/historial-datos-invalidos.exception';
import { TransicionEstadoNotificacionInvalidaException } from '../exceptions/transicion-estado-notificacion-invalida.exception';

const CAUSAS_DE_VIGENCIA = [
  'TTL_EXPIRADO_EN_INVOCACION',
  'TTL_EXPIRADO_EN_REINTENTO',
];

/** La cola técnica (RF-94) distingue dos vencimientos; el historial, uno. */
export function causaParaHistorial(causa: string | null): string | null {
  return causa !== null && CAUSAS_DE_VIGENCIA.includes(causa)
    ? CAUSA_TTL_SUPERADO
    : causa;
}

const FORMATO_CAUSA = /^[A-Z][A-Z0-9_]{1,59}$/;
const LONGITUD_MAXIMA_ID_EVENTO = 64;
const DESTINOS = ['CHAT', 'DIARIO', 'GAMIFICACION', 'PARTICIPANTES'];
const ROLES_EQUIPO = ['ADMINISTRATIVO', 'COORDINADOR_PSI'];

/** Reglas del historial que la BD también hace cumplir (defensa en dos capas). */
export function validarNuevaNotificacion(n: NuevaNotificacionHistorial): void {
  const definicion = EVENTOS_NOTIFICACION[n.evento] as
    | (typeof EVENTOS_NOTIFICACION)[keyof typeof EVENTOS_NOTIFICACION]
    | undefined;
  if (!definicion)
    throw new HistorialDatosInvalidosException('EVENTO_DESCONOCIDO');
  if (definicion.tipo !== n.tipoMensaje)
    throw new HistorialDatosInvalidosException('TIPO_NO_CORRESPONDE_AL_EVENTO');

  const esEquipo = ROLES_EQUIPO.includes(n.rolDestinatario);
  if ((definicion.destinatario === 'EQUIPO_PSICOLOGIA') !== esEquipo)
    throw new HistorialDatosInvalidosException('ROL_NO_CORRESPONDE_AL_EVENTO');

  const sinSeleccion =
    n.texto === '' &&
    n.idMensaje === null &&
    !esEquipo &&
    (n.estadoEntrega === 'PENDIENTE' || n.estadoEntrega === 'NO_ENVIADA');
  if (n.texto.trim() === '' && !sinSeleccion)
    throw new HistorialDatosInvalidosException('TEXTO_VACIO');
  const idEvento = n.idEvento.trim();
  if (idEvento === '' || idEvento.length > LONGITUD_MAXIMA_ID_EVENTO)
    throw new HistorialDatosInvalidosException('ID_EVENTO_INVALIDO');
  if (n.destino !== null && !DESTINOS.includes(n.destino))
    throw new HistorialDatosInvalidosException('DESTINO_INVALIDO');
  if (!ESTADOS_INICIALES.includes(n.estadoEntrega))
    throw new HistorialDatosInvalidosException('ESTADO_INICIAL_INVALIDO');
  validarCausa(n.estadoEntrega, n.causa);
}

/** La causa es obligatoria en los estados que no se entregaron y siempre tiene formato. */
export function validarCausa(
  estado: EstadoEntrega,
  causa: string | null,
): void {
  if (causa !== null && !FORMATO_CAUSA.test(causa))
    throw new HistorialDatosInvalidosException('CAUSA_INVALIDA');
  if (ESTADOS_CON_CAUSA.includes(estado) && causa === null)
    throw new HistorialDatosInvalidosException('CAUSA_OBLIGATORIA');
}

export function validarTransicion(
  desde: EstadoEntrega,
  hacia: EstadoEntrega,
): void {
  if (!TRANSICIONES_ESTADO[desde]?.includes(hacia))
    throw new TransicionEstadoNotificacionInvalidaException(desde, hacia);
}
