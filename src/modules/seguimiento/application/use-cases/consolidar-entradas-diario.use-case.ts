import { Injectable, Logger } from '@nestjs/common';
import {
  INTENTOS_DIARIO,
  proximoIntentoDiario,
  type MotivoOmisionDiario,
  type PendienteDiario,
  type ResultadoConsolidacionDiario,
} from '../../domain/consolidacion-diario';
import { ConsolidacionDiarioPort } from '../ports/consolidacion-diario.port';
import { FuenteDiarioPort } from '../ports/fuentes-adherencia.port';

const lote = 50;

/** RF-54: copia en M-05 los campos estructurados de cada entrada pendiente. */
@Injectable()
export class ConsolidarEntradasDiarioUseCase {
  private readonly logger = new Logger(ConsolidarEntradasDiarioUseCase.name);

  constructor(
    private readonly repositorio: ConsolidacionDiarioPort,
    private readonly diario: FuenteDiarioPort,
  ) {}

  async execute(ahora = new Date()): Promise<ResultadoConsolidacionDiario[]> {
    const pendientes = await this.repositorio.listarPendientes(ahora, lote);
    const resultados: ResultadoConsolidacionDiario[] = [];
    for (const pendiente of pendientes) {
      try {
        const resultado = await this.consolidar(pendiente, ahora);
        if (resultado) resultados.push(resultado);
      } catch (error) {
        resultados.push(await this.fallar(pendiente, ahora, error));
      }
    }
    return resultados;
  }

  private async consolidar(
    pendiente: PendienteDiario,
    ahora: Date,
  ): Promise<ResultadoConsolidacionDiario | null> {
    const { id_entrada, id_usuario } = pendiente;
    const lectura = await this.diario.entradaParaConsolidar(
      id_usuario,
      id_entrada,
    );
    return this.repositorio.ejecutar(async (tx) => {
      if (!(await tx.tomarPendiente(id_entrada))) return null;

      let resultado: ResultadoConsolidacionDiario;
      if (lectura.estado !== 'DISPONIBLE') {
        resultado = this.resultado(
          pendiente,
          ahora,
          'OMITIDA',
          lectura.estado === 'ACCESO_DENEGADO'
            ? 'SIN_CONSENTIMIENTO'
            : 'ENTRADA_NO_DISPONIBLE',
        );
      } else if (
        (await tx.guardar(id_usuario, lectura.entrada)) === 'OMITIDA'
      ) {
        resultado = this.resultado(
          pendiente,
          ahora,
          'OMITIDA',
          'YA_CONSOLIDADA',
        );
      } else {
        const { nivel_deseo_consumo, fecha_hora_registro } = lectura.entrada;
        if (nivel_deseo_consumo !== null) {
          await tx.deteccion.evaluar({
            idUsuario: id_usuario,
            origen: 'DIARIO',
            idRegistro: id_entrada,
            nivelOriginal: nivel_deseo_consumo,
            fecha: new Date(fecha_hora_registro),
          });
        }
        await tx.recalculo.encolar(id_usuario, 'NUEVA_ENTRADA_DIARIO', null);
        resultado = this.resultado(pendiente, ahora, 'EXITOSA');
      }
      await tx.registrarBitacora(resultado);
      await tx.quitarPendiente(id_entrada);
      return resultado;
    });
  }

  private async fallar(
    pendiente: PendienteDiario,
    ahora: Date,
    error: unknown,
  ): Promise<ResultadoConsolidacionDiario> {
    const intentos = pendiente.intentos + 1;
    const resultado = this.resultado(pendiente, ahora, 'FALLIDA');
    try {
      await this.repositorio.registrarFallo({
        idEntrada: pendiente.id_entrada,
        error: error instanceof Error ? error.name : 'ERROR_DESCONOCIDO',
        proximoIntento: proximoIntentoDiario(intentos, ahora),
        bitacora: intentos === INTENTOS_DIARIO ? resultado : null,
      });
    } catch {
      // El pendiente sigue ahí y se atiende en el siguiente sondeo.
      this.logger.error('No fue posible registrar un fallo de consolidación.');
    }
    return resultado;
  }

  private resultado(
    { id_entrada, id_usuario }: PendienteDiario,
    ahora: Date,
    resultado: ResultadoConsolidacionDiario['resultado'],
    motivo?: MotivoOmisionDiario,
  ): ResultadoConsolidacionDiario {
    return {
      id_registro: id_entrada,
      id_entrada,
      id_usuario,
      resultado,
      ...(motivo && { motivo }),
      timestamp: ahora.toISOString(),
    };
  }
}
