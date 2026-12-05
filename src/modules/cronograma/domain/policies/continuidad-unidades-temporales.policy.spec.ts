import { buscarRupturaContinuidad } from './continuidad-unidades-temporales.policy';

const unidad = (nombre: string, inicio: string, fin: string) => ({
  nombre,
  fechaInicio: new Date(`${inicio}T00:00:00.000Z`),
  fechaFin: new Date(`${fin}T00:00:00.000Z`),
});

describe('buscarRupturaContinuidad', () => {
  it('acepta unidades continuas sin importar el orden recibido', () => {
    expect(
      buscarRupturaContinuidad([
        unidad('Semana 2', '2027-01-11', '2027-01-17'),
        unidad('Semana 1', '2027-01-04', '2027-01-10'),
      ]),
    ).toBeNull();
  });

  it('acepta una sola unidad o ninguna', () => {
    expect(buscarRupturaContinuidad([])).toBeNull();
    expect(
      buscarRupturaContinuidad([unidad('Única', '2027-01-04', '2027-01-10')]),
    ).toBeNull();
  });

  it('detecta los días libres entre dos unidades', () => {
    const ruptura = buscarRupturaContinuidad([
      unidad('Semana 1', '2027-01-04', '2027-01-12'),
      unidad('Semana 2', '2027-01-16', '2027-01-22'),
    ]);

    expect(ruptura?.tipo).toBe('HUECO');
    expect(ruptura?.dias).toBe(3);
    expect(ruptura?.anterior.nombre).toBe('Semana 1');
    expect(ruptura?.siguiente.nombre).toBe('Semana 2');
  });

  it('detecta que dos unidades comparten días', () => {
    expect(
      buscarRupturaContinuidad([
        unidad('Semana 1', '2027-01-04', '2027-01-11'),
        unidad('Semana 2', '2027-01-11', '2027-01-17'),
      ]),
    ).toEqual(expect.objectContaining({ tipo: 'SOLAPE', dias: 1 }));
  });
});
