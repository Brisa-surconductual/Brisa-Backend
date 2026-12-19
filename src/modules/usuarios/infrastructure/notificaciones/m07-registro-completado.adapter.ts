import { Injectable } from '@nestjs/common';
import type {
  EventoRegistroCompletado,
  RegistroCompletadoRecibido,
} from '../../../../shared/application/contracts/registro-completado';
import {
  AvisarNuevoEstudianteUseCase,
  ORIGEN_REGISTRO_COMPLETADO_M01,
} from '../../../notificaciones/application/use-cases/avisar-nuevo-estudiante.use-case';
import { RegistroCompletadoPort } from '../../application/ports/registro-completado.port';

@Injectable()
export class M07RegistroCompletadoAdapter extends RegistroCompletadoPort {
  constructor(private readonly aviso: AvisarNuevoEstudianteUseCase) {
    super();
  }

  avisarRegistroCompletado(
    evento: EventoRegistroCompletado,
  ): Promise<RegistroCompletadoRecibido> {
    return this.aviso.execute(evento, ORIGEN_REGISTRO_COMPLETADO_M01);
  }
}
