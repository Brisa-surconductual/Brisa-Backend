import { TIPOS_MENSAJE } from '../mensajes.types';

/** Los seis tipos del banco (RF-84) y el aviso al equipo de psicología. */
export const TIPOS_NOTIFICACION = [
  ...TIPOS_MENSAJE,
  'NUEVO_ESTUDIANTE',
] as const;

export type TipoNotificacion = (typeof TIPOS_NOTIFICACION)[number];
