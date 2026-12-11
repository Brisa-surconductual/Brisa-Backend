import { Injectable } from '@nestjs/common';
import {
  PARAMETROS_REINTENTOS_POR_DEFECTO,
  type ParametrosReintentos,
} from '../../domain/policies/politica-reintentos';

function entero(valor: string | undefined, porDefecto: number, minimo: number) {
  const numero = Number(valor);
  return valor !== undefined && Number.isInteger(numero) && numero >= minimo
    ? numero
    : porDefecto;
}

/** Parámetros técnicos de entrega, ajustables por variables de entorno. */
@Injectable()
export class ConfiguracionPush {
  reintentos(): ParametrosReintentos {
    return {
      maxReintentos: entero(
        process.env.PUSH_MAX_REINTENTOS,
        PARAMETROS_REINTENTOS_POR_DEFECTO.maxReintentos,
        0,
      ),
      retardoBaseSegundos: entero(
        process.env.PUSH_RETARDO_BASE_SEGUNDOS,
        PARAMETROS_REINTENTOS_POR_DEFECTO.retardoBaseSegundos,
        1,
      ),
    };
  }

  /** Ruta de prueba: solo fuera de producción y con la variable en true. */
  rutaPruebaHabilitada(): boolean {
    return (
      process.env.NOTIFICACIONES_RUTA_PRUEBA === 'true' &&
      process.env.NODE_ENV !== 'production'
    );
  }
}
