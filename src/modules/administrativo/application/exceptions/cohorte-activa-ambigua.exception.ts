import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** Hay más de una cohorte activa y el panel no puede elegir una (RF-140). */
export class CohorteActivaAmbiguaException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'Hay más de una cohorte activa. Revise la gestión de cohortes para determinar cuál corresponde al panel principal.',
      'COHORTE_ACTIVA_AMBIGUA',
    );
  }
}
