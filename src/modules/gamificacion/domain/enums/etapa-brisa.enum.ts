export enum EtapaBrisa {
  SEMILLA = 'SEMILLA',
  BROTE = 'BROTE',
  PLANTA_JOVEN = 'PLANTA_JOVEN',
  PLANTA_MADURA = 'PLANTA_MADURA',
  FLORACION = 'FLORACION',
}

/** Posición de la etapa en el crecimiento (RF-109): Brisa nunca retrocede. */
export function ordenEtapa(etapa: EtapaBrisa): number {
  return Object.values(EtapaBrisa).indexOf(etapa) + 1;
}
