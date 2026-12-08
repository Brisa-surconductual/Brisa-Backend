import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { UnidadesTemporalesChatPort } from '../../../cronograma/application/ports/unidades-temporales-chat.port';
import { NodoConversacional } from '../../domain/entities/flujo/nodo-conversacional.entity';
import {
  HabilitacionNodoChat,
  HabilitacionNodoChatRepository,
} from '../../domain/repositories/habilitacion-nodo-chat.repository';
import { unidadesDeFlujos } from './consultas-nodo-extra';

/** Pregunta al cronograma (M04), dueño de las fechas, si el día del nodo ya se abrió. */
@Injectable()
export class CronogramaHabilitacionNodoChatRepository extends HabilitacionNodoChatRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cronograma: UnidadesTemporalesChatPort,
  ) {
    super();
  }

  async consultar(
    idUsuario: string,
    nodo: NodoConversacional,
  ): Promise<HabilitacionNodoChat> {
    const unidades = await unidadesDeFlujos(this.prisma, [nodo.idFlujo]);
    const unidad = unidades.get(nodo.idFlujo);
    const apertura =
      unidad === undefined || nodo.diaUnidad === null
        ? null
        : await this.cronograma.aperturaDia(idUsuario, unidad, nodo.diaUnidad);
    // Sin apertura (flujo sin unidad, o unidad que ya no es del cronograma del
    // estudiante) no hay regla temporal: puede terminar lo que empezó.
    return apertura === null || apertura <= new Date()
      ? { habilitado: true, fechaHabilitacion: null }
      : { habilitado: false, fechaHabilitacion: apertura };
  }
}
