import type {
  EventoGraduacionSimbolica,
  GraduacionSilenciada,
} from '../../../../shared/application/contracts/graduacion-simbolica';

export abstract class GraduacionSimbolicaPort {
  abstract avisarGraduacion(
    evento: EventoGraduacionSimbolica,
  ): Promise<GraduacionSilenciada>;
}
