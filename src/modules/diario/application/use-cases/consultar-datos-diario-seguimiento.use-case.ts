import { HttpException, Injectable } from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import {
  DatosDiarioSeguimientoRepository,
  type DatosDiarioSeguimiento,
  type PeriodoSeguimientoDiario,
} from '../../domain/repositories/datos-diario-seguimiento.repository';

@Injectable()
export class ConsultarDatosDiarioSeguimientoUseCase {
  constructor(private readonly datos: DatosDiarioSeguimientoRepository) {}

  async execute(
    modulo: { id: string; codigo: string },
    idUsuario: string,
    filtros: Record<string, unknown>,
  ): Promise<DatosDiarioSeguimiento> {
    const periodo: PeriodoSeguimientoDiario = {
      fecha_inicio: this.fecha(filtros.fecha_inicio),
      fecha_fin: this.fecha(filtros.fecha_fin),
    };
    const solicitud = {
      idModulo: modulo.id,
      idUsuario: isUUID(idUsuario) ? idUsuario : null,
      periodo,
    };
    if (modulo.codigo !== 'SEGUIM') {
      await this.datos.auditarRechazo(solicitud, 'MODULO_NO_AUTORIZADO');
      throw new HttpException(
        {
          status: 403,
          codigo: 'MODULO_NO_AUTORIZADO',
          mensaje: 'El módulo no está autorizado para consultar el diario.',
        },
        403,
      );
    }
    if (
      !solicitud.idUsuario ||
      Object.keys(filtros).some(
        (campo) => campo !== 'fecha_inicio' && campo !== 'fecha_fin',
      ) ||
      (filtros.fecha_inicio !== undefined && !periodo.fecha_inicio) ||
      (filtros.fecha_fin !== undefined && !periodo.fecha_fin) ||
      (periodo.fecha_inicio &&
        periodo.fecha_fin &&
        periodo.fecha_inicio > periodo.fecha_fin)
    ) {
      await this.datos.auditarRechazo(solicitud, 'DIARIO_CONSULTA_INVALIDA');
      throw new HttpException(
        {
          status: 400,
          codigo: 'DIARIO_CONSULTA_INVALIDA',
          mensaje: 'Los parámetros de consulta no son válidos.',
        },
        400,
      );
    }

    const resultado = await this.datos.consultar({ ...solicitud, idUsuario });
    if (!resultado) {
      throw new HttpException(
        {
          status: 403,
          codigo: 'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
          mensaje: 'El participante no tiene consentimiento vigente.',
        },
        403,
      );
    }
    return resultado;
  }

  private fecha(valor: unknown): string | null {
    return typeof valor === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
      !valor.startsWith('0000') &&
      isISO8601(valor, { strict: true })
      ? valor
      : null;
  }
}
