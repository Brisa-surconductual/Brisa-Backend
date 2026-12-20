import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { EstadoPresentacion } from '../enums/estado-presentacion.enum';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { TipoCelebracion } from '../enums/tipo-celebracion.enum';
import { Celebracion, type CelebracionProps } from './celebracion.entity';

const base: CelebracionProps = {
  fechaCreacion: new Date(),
  idCelebracion: 'c',
  idUsuario: 'u',
  tipo: TipoCelebracion.LOGRO_DESBLOQUEADO,
  idLogro: 'l',
  etapa: null,
  mensaje: 'Lo lograste',
  expresion: null,
  estado: EstadoPresentacion.PENDIENTE,
  eventoEmitidoM07: false,
  fechaPresentacion: null,
};
const con = (cambios: Partial<CelebracionProps>) => () =>
  new Celebracion({ ...base, ...cambios });

describe('Celebracion (RF-113)', () => {
  it('lleva logro o etapa según el tipo', () => {
    expect(codigoDe(con({}))).toBeUndefined();
    expect(codigoDe(con({ etapa: EtapaBrisa.BROTE }))).toBe(
      'CELEBRACION_INCOHERENTE',
    );
    expect(codigoDe(con({ tipo: TipoCelebracion.CAMBIO_ETAPA }))).toBe(
      'CELEBRACION_INCOHERENTE',
    );
  });
  it('liga la presentación con su fecha', () => {
    expect(codigoDe(con({ estado: EstadoPresentacion.PRESENTADO }))).toBe(
      'CELEBRACION_INCOHERENTE',
    );
  });
});
