import { Injectable } from '@nestjs/common';
import {
  diaColombia,
  FrecuenciaConsumoCalculador,
  moverDia,
} from '../../domain/consumo/frecuencia-consumo.calculador';
import {
  RachaCalculador,
  VERSION_RACHA,
} from '../../domain/racha/racha.calculador';
import type {
  CalculadorIndicadores,
  Indicador,
  ResultadoCalculo,
} from '../ports/calculador-indicadores';
import { ConsumoRepository } from '../ports/consumo.repository';
import { InteraccionesUsuarioPort } from '../ports/interacciones-usuario.port';
import { ParametrosVigentesPort } from '../ports/parametros-vigentes.port';
import { RachaRepository } from '../ports/racha.repository';
import { UnidadesConsumoService } from '../services/unidades-consumo.service';

/** RF-59 v2.3: racha activa de días sin vapeo, calculada solo cuando RF-56 lo dispara. */
@Injectable()
export class CalcularRachaUseCase implements CalculadorIndicadores {
  readonly indicadores = ['RACHA'] as const;

  constructor(
    private readonly repositorio: RachaRepository,
    private readonly consumo: ConsumoRepository,
    private readonly interacciones: InteraccionesUsuarioPort,
    private readonly unidades: UnidadesConsumoService,
    private readonly parametros: ParametrosVigentesPort,
  ) {}

  async calcular(
    idUsuario: string,
    _solicitados: Indicador[],
    ahora: Date,
  ): Promise<ResultadoCalculo> {
    // El día sale de `ahora` (UTC-5), nunca del reloj del servidor.
    const hoy = diaColombia(ahora);
    const [reportes, dias, unidades, snapshot, maximoPrevio] =
      await Promise.all([
        this.consumo.obtenerReportes(idUsuario),
        this.interacciones.diasConInteraccion(idUsuario, hoy),
        this.unidades.listar(idUsuario, ahora),
        this.parametros.obtenerSnapshot(),
        this.repositorio.obtenerMaximo(idUsuario),
      ]);
    const rangoMaximo = snapshot.RANGO_FRECUENCIA_DIARIA;
    const diasAusenciaRuptura = snapshot.AUSENCIA_RUPTURA_RACHA;
    // Mapa de RF-57: el reporte más reciente de cada día y sin valores fuera de rango.
    const { diarias } = FrecuenciaConsumoCalculador(
      reportes,
      [],
      rangoMaximo,
      hoy,
    );
    // Sin cronograma no hay inicio de programa: no se evalúa ningún día.
    const inicioPrograma = unidades[0]?.inicio ?? moverDia(hoy, 1);

    const resultado = RachaCalculador({
      fechaCalculo: hoy,
      inicioPrograma,
      reportes: diarias.map(({ fecha, valor }) => ({ fecha, valor })),
      diasConInteraccion: dias,
      diasAusenciaRuptura,
      maximoPrevio,
    });
    const { senalesNuevas } = await this.repositorio.guardar(
      idUsuario,
      ahora,
      resultado,
      {
        parametros_usados: {
          AUSENCIA_RUPTURA_RACHA: diasAusenciaRuptura,
          RANGO_FRECUENCIA_DIARIA: rangoMaximo,
        },
        referencia_datos_fuente: {
          fecha_calculo: hoy,
          inicio_programa: unidades[0]?.inicio ?? null,
          dias_con_reporte: diarias.length,
          dias_con_interaccion: dias.length,
        },
      },
    );
    return {
      indicadores: [
        {
          indicador: 'RACHA',
          estado: 'ACTUALIZADO',
          version: VERSION_RACHA,
          evidencia: {
            racha_activa: resultado.racha_activa,
            estado_racha: resultado.estado_racha,
            maximo_historico_racha: resultado.maximo_historico_racha,
            causa_ultima_ruptura: resultado.causa_ultima_ruptura,
            senales_nuevas: senalesNuevas,
          },
        },
      ],
    };
  }
}
