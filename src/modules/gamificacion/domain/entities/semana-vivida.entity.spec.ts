import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../enums/expresion-brisa.enum';
import { SemanaVivida } from './semana-vivida.entity';

describe('SemanaVivida (RF-104)', () => {
  const con = (fechaCompletado: Date | null) => () =>
    new SemanaVivida({
      idSemana: 's',
      idUsuario: 'u',
      idCapitulo: 'c',
      idContenido: 'k',
      idUnidadTemporal: null,
      etapa: EtapaBrisa.BROTE,
      expresion: ExpresionBrisa.ALEGRE,
      accesorios: [],
      idVersionEscenario: 'e',
      fechaInicio: new Date('2026-01-08'),
      fechaCompletado,
    });
  it('no se completa antes de empezar', () => {
    expect(codigoDe(con(null))).toBeUndefined();
    expect(codigoDe(con(new Date('2026-01-01')))).toBe('PERIODO_INVALIDO');
  });
});
