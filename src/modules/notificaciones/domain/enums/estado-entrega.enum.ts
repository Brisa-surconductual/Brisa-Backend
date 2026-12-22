/** Estado de entrega de una notificación en el historial (RF-95). */
export const ESTADOS_ENTREGA = [
  'GENERADA',
  'PENDIENTE',
  'ENTREGADA',
  'FALLIDA',
  'EXPIRADA',
  'NO_ENVIADA',
  'CANCELADA',
] as const;

export type EstadoEntrega = (typeof ESTADOS_ENTREGA)[number];

/** Estados en los que una notificación puede registrarse por primera vez. */
export const ESTADOS_INICIALES: readonly EstadoEntrega[] = [
  'GENERADA',
  'PENDIENTE',
  'NO_ENVIADA',
];

/** Estados que exigen explicar la causa. */
export const ESTADOS_CON_CAUSA: readonly EstadoEntrega[] = [
  'FALLIDA',
  'EXPIRADA',
  'NO_ENVIADA',
  'CANCELADA',
];

/** Cambios de estado válidos; los estados que no aparecen son terminales. */
export const TRANSICIONES_ESTADO: Readonly<
  Partial<Record<EstadoEntrega, readonly EstadoEntrega[]>>
> = {
  GENERADA: ['PENDIENTE', 'NO_ENVIADA', 'CANCELADA'],
  PENDIENTE: ['ENTREGADA', 'FALLIDA', 'EXPIRADA', 'NO_ENVIADA', 'CANCELADA'],
};
