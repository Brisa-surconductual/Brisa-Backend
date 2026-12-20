import { exigir } from './reglas-comunes';
import { EstadoPresentacion } from '../enums/estado-presentacion.enum';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../enums/expresion-brisa.enum';
import { TipoCelebracion } from '../enums/tipo-celebracion.enum';

export interface CelebracionProps {
  readonly idCelebracion: string;
  readonly idUsuario: string;
  readonly tipo: TipoCelebracion;
  readonly idLogro: string | null;
  readonly etapa: EtapaBrisa | null;
  readonly mensaje: string;
  readonly expresion: ExpresionBrisa | null;
  readonly estado: EstadoPresentacion;
  readonly eventoEmitidoM07: boolean;
  readonly fechaPresentacion: Date | null;
  readonly fechaCreacion: Date;
}

/** RF-113: celebración dentro de la aplicación. */
export class Celebracion {
  constructor(readonly datos: CelebracionProps) {
    const porLogro = datos.tipo === TipoCelebracion.LOGRO_DESBLOQUEADO;
    exigir(
      porLogro === (datos.idLogro !== null) &&
        porLogro === (datos.etapa === null) &&
        (datos.estado === EstadoPresentacion.PRESENTADO) ===
          (datos.fechaPresentacion !== null),
      'CELEBRACION_INCOHERENTE',
      'Los datos no corresponden al tipo o al estado de la celebración.',
    );
  }
}
