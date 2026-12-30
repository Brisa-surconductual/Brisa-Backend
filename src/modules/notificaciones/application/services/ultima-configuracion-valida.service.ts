import { Injectable } from '@nestjs/common';
import type { ParametrosNotificacion } from '../../domain/parametros.types';
import { validarParametro } from '../../domain/policies/parametros.policy';

/** RF-89: respaldo compartido por el motor y la comprobación final del envío. */
@Injectable()
export class UltimaConfiguracionValidaService {
  private valida: ParametrosNotificacion | null = null;

  /** Si algún valor leído es inválido lanza y conserva la anterior. */
  registrar(leidos: Record<keyof ParametrosNotificacion, unknown>): void {
    this.valida = {
      LIMITE_DIARIO: validarParametro('LIMITE_DIARIO', leidos.LIMITE_DIARIO),
      INTERVALO_MINIMO: validarParametro(
        'INTERVALO_MINIMO',
        leidos.INTERVALO_MINIMO,
      ),
      FRANJAS_HORARIAS: validarParametro(
        'FRANJAS_HORARIAS',
        leidos.FRANJAS_HORARIAS,
      ),
    };
  }

  obtener(): ParametrosNotificacion | null {
    return this.valida;
  }
}
