import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

import { RupturaContinuidad } from '../../policies/continuidad-unidades-temporales.policy';

const fecha = (valor: Date) => valor.toISOString().slice(0, 10);
const plural = (dias: number) => (dias === 1 ? '1 día' : `${dias} días`);

/**
 * 422: las unidades dejarían días sin unidad vigente (o compartidos). El
 * mensaje nombra las dos unidades y sus fechas.
 */
export class UnidadesTemporalesNoContinuasException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor(ruptura: RupturaContinuidad) {
    const { anterior, siguiente, dias, tipo } = ruptura;
    const situacion =
      tipo === 'HUECO'
        ? `quedan ${plural(dias)} sin unidad`
        : `se comparten ${plural(dias)}`;
    super(
      `Entre «${anterior.nombre}» (termina el ${fecha(anterior.fechaFin)}) y ` +
        `«${siguiente.nombre}» (empieza el ${fecha(siguiente.fechaInicio)}) ${situacion}. ` +
        'Cada unidad debe empezar el día siguiente a la fecha de fin de la anterior.',
      'UNIDADES_TEMPORALES_NO_CONTINUAS',
    );
  }
}
