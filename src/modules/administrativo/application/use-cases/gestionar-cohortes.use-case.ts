import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  CronogramaPort,
  type CronogramaParaAsociar,
} from '../../../cronograma/application/ports/cronograma.port';
import { EstadoCronograma } from '../../../cronograma/domain/enums/estado-cronograma.enum';
import {
  validarCambioFechaInicio,
  validarFechasCohorte,
  validarFechasSegunPlantilla,
  validarTransicionCohorte,
} from '../../domain/entities/cohorte/cohorte.entity';
import type {
  Cohorte,
  DatosCohorte,
} from '../../domain/entities/cohorte/cohorte.entity';
import { AccionAdministrativa } from '../../domain/enums/accion-administrativa.enum';
import { EstadoCohorte } from '../../domain/enums/estado-cohorte.enum';
import { OperacionCohorte } from '../../domain/enums/operacion-cohorte.enum';
import { RecursoAuditado } from '../../domain/enums/recurso-auditado.enum';
import { AdministrativoDomainException } from '../../domain/exceptions/domain.exception';
import { CohortesRepository } from '../../domain/repositories/cohortes.repository';
import { fechaCalendarioBogota } from '../../domain/value-objects/rango-fechas-programa.vo';
import type { AccionAuditable } from '../../domain/results/accion-auditable';
import type { ContextoAuditoria } from '../../domain/results/contexto-auditoria';
import { CohorteException } from '../exceptions/cohorte.exception';
import { AuditoriaService } from '../services/auditoria.service';

type CambiosCohorte = Partial<DatosCohorte & { estado: EstadoCohorte }>;
type ActorCohorte = ContextoAuditoria & { idUsuario: string };

function accionGestion(
  idRecurso: string,
  operacion: OperacionCohorte,
): AccionAuditable {
  return {
    accion: AccionAdministrativa.GESTION_COHORTE,
    recurso: RecursoAuditado.COHORTE,
    idRecurso,
    detalle: { operacion },
  };
}

function operacionDeCambio(estado?: EstadoCohorte): OperacionCohorte {
  if (estado === EstadoCohorte.ACTIVA) return OperacionCohorte.ACTIVAR;
  if (estado === EstadoCohorte.INACTIVA) return OperacionCohorte.INACTIVAR;
  return OperacionCohorte.EDITAR;
}

@Injectable()
export class GestionarCohortesUseCase {
  constructor(
    private readonly cohortes: CohortesRepository,
    private readonly cronogramas: CronogramaPort,
    private readonly auditoria: AuditoriaService,
  ) {}

  crear(ctx: ActorCohorte, datos: DatosCohorte): Promise<Cohorte> {
    const id = randomUUID();
    return this.ejecutar(
      ctx,
      accionGestion(id, OperacionCohorte.CREAR),
      async (tx) => {
        validarFechasCohorte(datos);
        const cronograma = await this.exigirCronogramaAsociable(
          tx,
          datos.id_cronograma,
        );
        this.exigirDuracionDelCronograma(datos, cronograma);
        return this.cohortes.crear(tx, id, datos, ctx.idUsuario);
      },
    );
  }

  actualizar(
    ctx: ActorCohorte,
    id: string,
    cambios: CambiosCohorte,
  ): Promise<Cohorte> {
    const { estado, ...campos } = cambios;
    const editaDatos = Object.values(campos).some(
      (valor) => valor !== undefined,
    );
    // Cohortes anteriores a la regla de duración conservan sus fechas mientras
    // no se toquen las fechas ni el cronograma.
    const cambiaCalendario = [
      campos.fecha_inicio_programa,
      campos.fecha_fin_programa,
      campos.id_cronograma,
    ].some((valor) => valor !== undefined);

    return this.ejecutar(
      ctx,
      accionGestion(id, operacionDeCambio(estado)),
      async (tx) => {
        if (estado === undefined && !editaDatos)
          throw new CohorteException('COHORTE_SIN_CAMBIOS');
        const actual = await this.cohortes.buscarParaActualizar(tx, id);
        if (!actual) throw new CohorteException('COHORTE_NO_ENCONTRADA');
        if (estado !== undefined)
          validarTransicionCohorte(actual.estado, estado);

        const actualizada: Cohorte = {
          ...actual,
          nombre_cohorte: campos.nombre_cohorte ?? actual.nombre_cohorte,
          fecha_inicio_programa:
            campos.fecha_inicio_programa ?? actual.fecha_inicio_programa,
          fecha_fin_programa:
            campos.fecha_fin_programa ?? actual.fecha_fin_programa,
          id_cronograma: campos.id_cronograma ?? actual.id_cronograma,
          estado: estado ?? actual.estado,
        };
        validarFechasCohorte(actualizada);
        validarCambioFechaInicio(
          actual,
          actualizada.fecha_inicio_programa,
          fechaCalendarioBogota(new Date()),
        );
        if (editaDatos || estado === EstadoCohorte.ACTIVA) {
          const cronograma = await this.exigirCronogramaAsociable(
            tx,
            actualizada.id_cronograma,
            id,
          );
          if (cambiaCalendario)
            this.exigirDuracionDelCronograma(actualizada, cronograma);
        }
        return this.cohortes.actualizar(tx, actualizada, ctx.idUsuario);
      },
    );
  }

  private ejecutar(
    ctx: ActorCohorte,
    accion: AccionAuditable,
    operacion: (tx: Prisma.TransactionClient) => Promise<Cohorte>,
  ): Promise<Cohorte> {
    return this.auditoria
      .ejecutar(ctx, accion, operacion)
      .catch((error: unknown) => {
        if (error instanceof AdministrativoDomainException)
          throw CohorteException.desdeDominio(error);
        if (error instanceof ExcepcionDominio) throw error;
        throw new CohorteException('ERROR_PERSISTENCIA_COHORTE', error);
      });
  }

  /**
   * El cronograma de una cohorte debe estar activo, no puede ser el base y no
   * puede pertenecer a otra cohorte vigente: sus participantes lo siguen como
   * propio. Cada rechazo nombra el cronograma (y la cohorte que lo tiene).
   */
  private async exigirCronogramaAsociable(
    tx: Prisma.TransactionClient,
    idCronograma: string,
    idCohorte?: string,
  ): Promise<CronogramaParaAsociar> {
    const cronograma = await this.cronogramas.obtenerParaAsociar(
      tx,
      idCronograma,
    );
    if (cronograma === null)
      throw new CohorteException('CRONOGRAMA_NO_ENCONTRADO');
    const { nombre } = cronograma;
    if (cronograma.esBase)
      throw new CohorteException('CRONOGRAMA_BASE_NO_ASIGNABLE', undefined, {
        mensaje: `El cronograma «${nombre}» es el cronograma base de los estudiantes sin cohorte y no se puede asignar a una cohorte.`,
        detalles: { id_cronograma: idCronograma, nombre_cronograma: nombre },
      });
    if (cronograma.estado !== EstadoCronograma.ACTIVO)
      throw new CohorteException('CRONOGRAMA_NO_ACTIVO', undefined, {
        mensaje: `El cronograma «${nombre}» no está activo: la cohorte debe asociarse a un cronograma psicoeducativo activo.`,
        detalles: { id_cronograma: idCronograma, nombre_cronograma: nombre },
      });
    const otra = await this.cohortes.buscarOtraCohorteDelCronograma(
      tx,
      idCronograma,
      idCohorte,
    );
    if (otra)
      throw new CohorteException(
        'CRONOGRAMA_YA_ASIGNADO_A_COHORTE',
        undefined,
        {
          mensaje: `El cronograma «${nombre}» ya pertenece a la cohorte «${otra.nombre_cohorte}».`,
          detalles: {
            id_cronograma: idCronograma,
            nombre_cronograma: nombre,
            id_cohorte: otra.id_cohorte,
            nombre_cohorte: otra.nombre_cohorte,
          },
        },
      );
    return cronograma;
  }

  /**
   * El programa dura lo mismo que la plantilla del cronograma. Un cronograma
   * sin unidades no tiene plantilla que comparar (activarlo ya exige unidades).
   */
  private exigirDuracionDelCronograma(
    datos: DatosCohorte,
    cronograma: CronogramaParaAsociar,
  ): void {
    const { nombre, inicioPlantilla, finPlantilla } = cronograma;
    if (inicioPlantilla === null || finPlantilla === null) return;
    validarFechasSegunPlantilla(datos, {
      nombre,
      inicio: inicioPlantilla,
      fin: finPlantilla,
    });
  }
}
