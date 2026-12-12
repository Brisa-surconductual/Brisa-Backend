import type {
  CambioParametroSeguimiento,
  ParametroSeguimiento,
} from '../../domain/parametros-seguimiento';

export const LISTAR_PARAMETROS_SEGUIMIENTO = 'seguimiento.parametros.listar';
export const OBTENER_PARAMETRO_SEGUIMIENTO = 'seguimiento.parametros.obtener';
export const ACTUALIZAR_PARAMETRO_SEGUIMIENTO =
  'seguimiento.parametros.actualizar';

/** Solicitudes en proceso a M-05. Cada una tiene un único consumidor. */
export interface SolicitudesParametrosSeguimiento {
  [LISTAR_PARAMETROS_SEGUIMIENTO]: {
    argumentos: [];
    respuesta: ParametroSeguimiento[];
  };
  [OBTENER_PARAMETRO_SEGUIMIENTO]: {
    argumentos: [tipo: string];
    respuesta: ParametroSeguimiento | null;
  };
  [ACTUALIZAR_PARAMETRO_SEGUIMIENTO]: {
    argumentos: [
      tipo: string,
      valorNuevo: unknown,
      valorAnteriorEsperado: unknown,
      idAdministrativo: string,
    ];
    respuesta: CambioParametroSeguimiento;
  };
}
