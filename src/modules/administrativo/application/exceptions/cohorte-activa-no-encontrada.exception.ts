import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/**
 * La cohorte consultada no existe o no está activa (RF-132 a RF-134, RF-141).
 * El mensaje depende de la vista que se intentaba mostrar.
 */
export class CohorteActivaNoEncontradaException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor(mensaje: string) {
    super(mensaje, 'COHORTE_ACTIVA_NO_ENCONTRADA');
  }
}
