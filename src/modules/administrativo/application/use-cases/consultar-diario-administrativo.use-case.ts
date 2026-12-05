import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AccionAdministrativa } from '../../domain/enums/accion-administrativa.enum';
import { EstadoAccion } from '../../domain/enums/estado-accion.enum';
import { ModoRegistroAuditoria } from '../../domain/enums/modo-registro-auditoria.enum';
import { RecursoAuditado } from '../../domain/enums/recurso-auditado.enum';
import {
  DiarioAdministrativoRepository,
  type ConsultaDiarioAdministrativo,
  type PaginaDiario,
} from '../../domain/repositories/diario-administrativo.repository';
import type {
  AccionAuditable,
  DetalleConsultaDiario,
} from '../../domain/results/accion-auditable';
import type { ContextoAuditoria } from '../../domain/results/contexto-auditoria';
import { RegistroAuditoriaException } from '../exceptions/registro-auditoria.exception';
import { BitacoraRepository } from '../ports/auditoria.port';
import { AuditoriaService } from '../services/auditoria.service';

@Injectable()
export class ConsultarDiarioAdministrativoUseCase {
  constructor(
    private readonly diario: DiarioAdministrativoRepository,
    private readonly bitacora: BitacoraRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  async execute(
    actor: ContextoAuditoria,
    codigo: string,
    pagina: PaginaDiario,
  ): Promise<ConsultaDiarioAdministrativo> {
    const detalle: DetalleConsultaDiario = {
      codigo_participante: codigo,
      finalidad_acceso: 'ANALISIS_ADMINISTRATIVO',
      tipo_contenido: 'TEXTO_COMPLETO',
      modulo_origen: 'M08',
      offset: pagina.offset,
      limit: pagina.limit,
    };
    let accion: AccionAuditable = {
      accion: AccionAdministrativa.CONSULTA_DIARIO,
      recurso: RecursoAuditado.DIARIO,
      detalle,
    };

    let resultado: ConsultaDiarioAdministrativo | null;
    try {
      resultado = await this.bitacora.enTransaccion(async (tx) => {
        const participante = await this.diario.buscarParticipante(tx, codigo);
        accion = { ...accion, idParticipante: participante?.idParticipante };
        if (!participante?.consentimientoVigente) {
          const motivo = participante
            ? 'CONSENTIMIENTO_NO_VIGENTE'
            : 'PARTICIPANTE_INEXISTENTE';
          await this.auditoria.registrar(
            actor,
            {
              ...accion,
              detalle: { ...detalle, motivo },
              estado: EstadoAccion.DENEGADA,
            },
            { modo: ModoRegistroAuditoria.SINCRONO, tx },
          );
          return null;
        }

        await this.auditoria.registrar(
          actor,
          { ...accion, estado: EstadoAccion.EXITOSA },
          { modo: ModoRegistroAuditoria.SINCRONO, tx },
        );
        const entradas = await this.diario.listar(tx, codigo, pagina);
        return { codigo_participante: codigo, ...entradas, ...pagina };
      }, 'RepeatableRead');
    } catch (error) {
      if (error instanceof RegistroAuditoriaException) throw error;
      await this.auditoria.registrarIntento(
        actor,
        { ...accion, detalle: { ...detalle, motivo: 'CONSULTA_FALLIDA' } },
        EstadoAccion.FALLIDA,
      );
      throw new ServiceUnavailableException({
        status: 503,
        codigo: 'DIARIO_CONSULTA_NO_DISPONIBLE',
        mensaje: 'No fue posible consultar el diario en este momento.',
      });
    }

    if (!resultado) {
      throw new NotFoundException({
        status: 404,
        codigo: 'PARTICIPANTE_NO_DISPONIBLE',
        mensaje: 'El participante no está disponible.',
      });
    }
    return resultado;
  }
}
