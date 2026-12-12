import type {
  IdentidadSesionSeguimiento,
  SesionParaSeguimiento,
  VariableParaConsolidacion,
} from '../../chat/application/ports/variables-etiquetadas.port';

type Evento = IdentidadSesionSeguimiento & { id_evento: string };

export type SolicitudConsolidacion =
  | (Evento & { origen: 'CIERRE_SESION'; timestamp: string })
  | (Evento & {
      origen: 'SOS';
      timestamp: string;
      nivel_craving_reportado: number | null;
    })
  | (IdentidadSesionSeguimiento & { origen: 'ABANDONO'; anterior_a: string });

export interface SesionConsolidable extends SesionParaSeguimiento {
  origen: SolicitudConsolidacion['origen'];
  fecha_fin: Date;
  variables: VariableParaConsolidacion[];
}

export interface ResultadoConsolidacion extends IdentidadSesionSeguimiento {
  tipo_sesion: 'REGULAR' | 'SOS';
  estado_cierre: 'ABANDONADA' | 'COMPLETADA';
  variables_nuevas: number;
  resultado: 'EXITOSA' | 'SIN_CAMBIOS' | 'OMITIDA' | 'FALLIDA';
  timestamp: string;
}

export type FuenteConsolidacion = 'NUEVA_SESION_CHAT' | 'SOS_ACTIVADO';

/** RF-53: ante más de 24 h de desviación se prefiere el reloj del servidor. */
export function instanteVariable(variable: VariableParaConsolidacion): Date {
  return Math.abs(
    variable.timestamp_interaccion.getTime() -
      variable.fecha_creacion_origen.getTime(),
  ) > 86_400_000
    ? variable.fecha_creacion_origen
    : variable.timestamp_interaccion;
}
