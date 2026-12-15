import { Injectable } from '@nestjs/common';
import { UnidadesTemporalesChatPort } from '../../../cronograma/application/ports/unidades-temporales-chat.port';
import {
  AtrasoRespuesta,
  clasificarAtraso,
} from '../../domain/policies/atraso-respuesta.policy';
import { ArbolConversacionalRepository } from '../../domain/repositories/arbol-conversacional.repository';
import type { RegistroTrazabilidad } from '../../domain/repositories/historial-interacciones.repository';

/**
 * Marca las respuestas atrasadas de una sesión. El día de cada pregunta sale
 * de su nodo y las aperturas ya cuentan las pausas del participante. Solo se
 * clasifica lo que tiene día: el SOS y los chats sin unidad no aparecen en el
 * resultado.
 */
@Injectable()
export class ClasificarAtrasoRespuestasService {
  constructor(
    private readonly arboles: ArbolConversacionalRepository,
    private readonly unidades: UnidadesTemporalesChatPort,
  ) {}

  /** Devuelve la marca por id de interacción. */
  async clasificar(
    sesion: { idUsuario: string; idFlujoConversacional: string | null },
    registros: Pick<
      RegistroTrazabilidad,
      'idInteraccion' | 'idNodo' | 'timestampInteraccion'
    >[],
  ): Promise<Map<string, AtrasoRespuesta>> {
    const marcas = new Map<string, AtrasoRespuesta>();
    if (sesion.idFlujoConversacional === null || registros.length === 0)
      return marcas;
    const flujo = await this.arboles.obtenerFlujo(sesion.idFlujoConversacional);
    const idUnidad = flujo?.idUnidadTemporal;
    if (!idUnidad) return marcas;

    const [nodos, unidad] = await Promise.all([
      this.arboles.buscarNodosPorIds([
        ...new Set(registros.map((r) => r.idNodo)),
      ]),
      this.unidades.buscar(idUnidad),
    ]);
    if (unidad === null) return marcas;
    const diaDe = new Map(nodos.map((n) => [n.idNodo, n.diaUnidad]));

    // El día N termina cuando se abre el N + 1.
    const cierres = new Map<number, Promise<Date | null>>();
    const cierre = (dia: number) => {
      let instante = cierres.get(dia);
      if (instante === undefined) {
        instante = this.unidades.aperturaDia(
          sesion.idUsuario,
          idUnidad,
          dia + 1,
        );
        cierres.set(dia, instante);
      }
      return instante;
    };

    for (const registro of registros) {
      const dia = diaDe.get(registro.idNodo);
      if (dia === undefined || dia === null) continue;
      const [finDia, finUnidad] = await Promise.all([
        cierre(dia),
        cierre(unidad.dias),
      ]);
      // La unidad puede no ser del cronograma actual del participante.
      if (finDia === null || finUnidad === null) continue;
      marcas.set(
        registro.idInteraccion,
        clasificarAtraso(registro.timestampInteraccion, finDia, finUnidad),
      );
    }
    return marcas;
  }
}
