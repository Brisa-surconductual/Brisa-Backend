import { Injectable } from '@nestjs/common';
import { PausaAdministrativa } from '../../../domain/entities/pausa-administrativa.entity';
import { MotivoPausaNoDisponible } from '../../../domain/enums/motivo-pausa-no-disponible.enum';
import { CronogramaUsuarioActivoNoEncontradoException } from '../../../domain/exeption/cronograma/cronograma-usuario-activo-no-encontrado.exception';
import { FechaInicioPausaFueraRangoException } from '../../../domain/exeption/pausa-administrativa/fecha-inicio-pausa-fuera-rango.exception';
import { FechasPausaInvalidasException } from '../../../domain/exeption/pausa-administrativa/fechas-pausa-invalidas.exception';
import { PausaAdministrativaSolapadaException } from '../../../domain/exeption/pausa-administrativa/pausa-administrativa-solapada.exception';
import { PausaAdministrativaRepository } from '../../../domain/repositories/pausa-administrativa.repository';
import { CronogramaAsignadoUsuario } from '../../../domain/results/cronograma-asignado-usuario';
import { IntervaloPausaVO } from '../../../domain/value-objects/intervalo-pausa.vo';
import { RegistrarPausaAdministrativaDtoRequest } from '../../dto/pausaAdministrativa/registrar-pausa-administrativa.dto-request';
import { RegistrarPausaAdministrativaDtoResponse } from '../../dto/pausaAdministrativa/registrar-pausa-administrativa.dto-response';
import { PausaAdministrativaException } from '../../exceptions/pausa-administrativa.exception';

@Injectable()
export class RegistrarPausaAdministrativaUseCase {
  constructor(
    private readonly pausaRepository: PausaAdministrativaRepository,
  ) {}

  async execute(
    idUsuario: string,
    idUsuarioAdministrativo: string,
    dto: RegistrarPausaAdministrativaDtoRequest,
  ): Promise<RegistrarPausaAdministrativaDtoResponse> {
    let cronograma: CronogramaAsignadoUsuario | null = null;

    try {
      const intervalo = new IntervaloPausaVO(
        dto.fecha_inicio_pausa,
        dto.fecha_fin_pausa,
      );
      cronograma = await this.resolverCronogramaDisponible(idUsuario);
      const fechaFinUsuario = cronograma.fechaFinUsuario as Date;

      if (
        intervalo.fechaInicio < cronograma.fechaInicioUsuario ||
        intervalo.fechaInicio > fechaFinUsuario
      ) {
        throw PausaAdministrativaException.fechaInicioFueraRango(
          cronograma.nombreCronograma,
          cronograma.fechaInicioUsuario,
          fechaFinUsuario,
        );
      }

      if (intervalo.fechaFin > intervalo.fechaInicio) {
        const solapada = await this.pausaRepository.buscarPausaSolapada(
          cronograma.idCronogramaUsuario,
          intervalo.fechaInicio,
          intervalo.fechaFin,
        );
        if (solapada) {
          throw PausaAdministrativaException.pausaSolapada(solapada);
        }
      }

      const pausa = PausaAdministrativa.registrar({
        idUsuario,
        idCronogramaUsuario: cronograma.idCronogramaUsuario,
        fechaInicio: intervalo.fechaInicio,
        fechaFin: intervalo.fechaFin,
        motivo: dto.motivo_pausa,
        idUsuarioAdministrativo,
      });
      const registrada = await this.pausaRepository.crear(pausa);

      return RegistrarPausaAdministrativaDtoResponse.crear(registrada);
    } catch (error: unknown) {
      throw this.traducirError(error, cronograma);
    }
  }

  private async resolverCronogramaDisponible(
    idUsuario: string,
  ): Promise<CronogramaAsignadoUsuario> {
    const participante =
      await this.pausaRepository.buscarCronogramaAsignado(idUsuario);

    if (!participante) {
      throw PausaAdministrativaException.participanteNoEncontrado();
    }

    const { cronograma } = participante;
    if (!cronograma) {
      throw PausaAdministrativaException.sinCronogramaAsignado();
    }

    switch (cronograma.motivoNoDisponible()) {
      case MotivoPausaNoDisponible.CRONOGRAMA_NO_ACTIVO:
        throw PausaAdministrativaException.cronogramaNoActivo(
          cronograma.nombreCronograma,
          cronograma.estadoCronograma,
        );
      case MotivoPausaNoDisponible.CRONOGRAMA_SIN_UNIDADES:
        throw PausaAdministrativaException.cronogramaSinUnidades(
          cronograma.nombreCronograma,
        );
      default:
        return cronograma;
    }
  }

  /**
   * Traduce al sobre `{ status, codigo, mensaje }` los errores que no nacen en
   * este caso de uso: el VO de fechas y las restricciones/triggers de la BD
   * (p. ej. una pausa concurrente que gana la carrera).
   */
  private traducirError(
    error: unknown,
    cronograma: CronogramaAsignadoUsuario | null,
  ): PausaAdministrativaException {
    if (error instanceof PausaAdministrativaException) {
      return error;
    }
    if (error instanceof FechasPausaInvalidasException) {
      return PausaAdministrativaException.fechasPausaInvalidas();
    }
    if (error instanceof PausaAdministrativaSolapadaException) {
      return PausaAdministrativaException.pausaSolapada();
    }
    if (
      error instanceof FechaInicioPausaFueraRangoException &&
      cronograma?.fechaFinUsuario
    ) {
      return PausaAdministrativaException.fechaInicioFueraRango(
        cronograma.nombreCronograma,
        cronograma.fechaInicioUsuario,
        cronograma.fechaFinUsuario,
      );
    }
    if (error instanceof CronogramaUsuarioActivoNoEncontradoException) {
      return PausaAdministrativaException.sinCronogramaAsignado();
    }

    return PausaAdministrativaException.errorRegistro(error);
  }
}
