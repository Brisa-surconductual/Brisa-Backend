import { Injectable } from '@nestjs/common';
import { CierresUnidadPort } from '../../application/ports/cierres-unidad.port';

/**
 * RF-75: el cierre es inmutable y guarda la racha de RF-59, que aún no
 * existe. Hasta entonces no se registra ninguno y las unidades quedan
 * pendientes; la HU de RF-59 los registra con su racha, en orden.
 */
@Injectable()
export class CierresUnidadNoDisponibleAdapter implements CierresUnidadPort {
  registrarDefinitivos(): Promise<number> {
    return Promise.resolve(0);
  }
}
