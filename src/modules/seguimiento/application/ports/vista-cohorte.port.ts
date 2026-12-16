export const NIVELES_SEGUIMIENTO = [
  'INICIAL',
  'EN_AVANCE',
  'AVANZADO',
  'CONSOLIDADO',
] as const;
export type NivelSeguimiento = (typeof NIVELES_SEGUIMIENTO)[number];
export type ModalidadCohorte = 'GRUPAL' | 'PERSONALIZADA';
export type DistribucionProgreso = Partial<Record<NivelSeguimiento, number>>;

export interface SnapshotCohorte {
  idUnidad: string | null;
  ultimaUnidadTranscurrida: string | null;
  totalParticipantes: number;
  /** Participantes cuya unidad no tuvo participación; no cuentan en `niveles`. */
  totalSinParticipacion: number;
  niveles: DistribucionProgreso;
  adherencia: number | null;
  craving: number | null;
  alertas: { INACTIVIDAD: number; CRAVING_ELEVADO: number };
  alertasGeneradas: { INACTIVIDAD: number; CRAVING_ELEVADO: number };
  fecha: Date;
  tieneDatos: boolean;
}

export abstract class VistaCohortePort {
  abstract obtener(
    idCohorte: string,
    modalidad: ModalidadCohorte | undefined,
    incluirCohorteInactiva: boolean,
  ): Promise<SnapshotCohorte[]>;

  abstract actualizarProgramada(): Promise<number>;

  /** Refresca las cohortes activas del usuario; devuelve las fotografías escritas. */
  abstract actualizarPorUsuario(idUsuario: string): Promise<number>;
}
