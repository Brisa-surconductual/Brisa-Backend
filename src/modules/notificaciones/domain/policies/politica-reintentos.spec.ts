import {
  decidirReintento,
  PARAMETROS_REINTENTOS_POR_DEFECTO as defecto,
} from './politica-reintentos';

describe('decidirReintento (RF-94)', () => {
  it('aplica retroceso exponencial 30 s, 60 s y 120 s', () => {
    expect(decidirReintento(1, 14_400, defecto)).toEqual({
      tipo: 'REINTENTAR',
      retardoSegundos: 30,
    });
    expect(decidirReintento(2, 14_400, defecto)).toEqual({
      tipo: 'REINTENTAR',
      retardoSegundos: 60,
    });
    expect(decidirReintento(3, 14_400, defecto)).toEqual({
      tipo: 'REINTENTAR',
      retardoSegundos: 120,
    });
  });

  it('no supera el máximo de reintentos', () => {
    expect(decidirReintento(4, 14_400, defecto)).toEqual({
      tipo: 'MAX_REINTENTOS',
    });
  });

  it('descarta el reintento si el retardo alcanza el tiempo de vida restante', () => {
    expect(decidirReintento(1, 30, defecto)).toEqual({
      tipo: 'TTL_INSUFICIENTE',
    });
    expect(decidirReintento(1, 31, defecto)).toEqual({
      tipo: 'REINTENTAR',
      retardoSegundos: 30,
    });
  });

  it('respeta parámetros configurados', () => {
    const parametros = { maxReintentos: 1, retardoBaseSegundos: 10 };
    expect(decidirReintento(1, 600, parametros)).toEqual({
      tipo: 'REINTENTAR',
      retardoSegundos: 10,
    });
    expect(decidirReintento(2, 600, parametros)).toEqual({
      tipo: 'MAX_REINTENTOS',
    });
  });
});
