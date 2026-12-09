import { ConsultaDiarioAdministrativoException } from '../exceptions/errores-operacion-administrativo';
import { PersistenciaConsultaDiarioException } from '../ports/errores-operacion-administrativo';
import { Injectable } from '@nestjs/common';
import { AccionAdministrativa } from '../../domain/enums/accion-administrativa.enum';
import { EstadoAccion } from '../../domain/enums/estado-accion.enum';
import { ModoRegistroAuditoria } from '../../domain/enums/modo-registro-auditoria.enum';
import { RecursoAuditado } from '../../domain/enums/recurso-auditado.enum';
import {
  DiarioAdministrativoRepository,
  type ConsultaDiarioAdministrativo,
  type ConsultaEntradasDiario,
} from '../../domain/repositories/diario-administrativo.repository';
import type {
  AccionAuditable,
  DetalleConsultaDiario,
} from '../../domain/results/accion-auditable';
import type { ContextoAuditoria } from '../../domain/results/contexto-auditoria';
import { ConsultaDiarioInvalidaException } from '../exceptions/consulta-diario-invalida.exception';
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
    consulta: ConsultaEntradasDiario,
  ): Promise<ConsultaDiarioAdministrativo> {
    const { offset, limit, fecha_inicio, fecha_fin, codigo_estado } = consulta;
    // Los filtros quedan siempre en el detalle; `null` = sin filtro.
    const detalle: DetalleConsultaDiario = {
      codigo_participante: codigo,
      finalidad_acceso: 'ANALISIS_ADMINISTRATIVO',
      tipo_contenido: 'TEXTO_COMPLETO',
      modulo_origen: 'M08',
      offset,
      limit,
      fecha_inicio,
      fecha_fin,
      codigo_estado,
    };
    let accion: AccionAuditable = {
      accion: AccionAdministrativa.CONSULTA_DIARIO,
      recurso: RecursoAuditado.DIARIO,
      detalle,
    };

    let resultado: ConsultaDiarioAdministrativo | null;
    try {
      resultado = await this.bitacora.enTransaccion(async (tx) => {
        // Un estado fuera del catálogo es un 400: ni se audita ni se lee el diario.
        if (
          codigo_estado !== null &&
          !(await this.diario.existeEstado(tx, codigo_estado))
        ) {
          throw new ConsultaDiarioInvalidaException();
        }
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
        // Solo después de registrar la auditoría en la misma transacción.
        const { items, total } = await this.diario.listar(tx, codigo, consulta);
        return { codigo_participante: codigo, items, total, offset, limit };
      }, 'RepeatableRead');
    } catch (error) {
      if (
        error instanceof RegistroAuditoriaException ||
        error instanceof ConsultaDiarioInvalidaException
      ) {
        throw error;
      }
      await this.auditoria.registrarIntento(
        actor,
        { ...accion, detalle: { ...detalle, motivo: 'CONSULTA_FALLIDA' } },
        EstadoAccion.FALLIDA,
      );
      throw new PersistenciaConsultaDiarioException(
        'NO_DISPONIBLE',
        'No fue posible consultar el diario en este momento.',
        'DIARIO_CONSULTA_NO_DISPONIBLE',
        error,
      );
    }

    if (!resultado) {
      throw new ConsultaDiarioAdministrativoException(
        'NO_ENCONTRADO',
        'El participante no está disponible.',
        'PARTICIPANTE_NO_DISPONIBLE',
      );
    }
    return resultado;
  }
}
