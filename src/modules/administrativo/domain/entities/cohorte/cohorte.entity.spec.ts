import { EstadoCohorte } from '../../enums/estado-cohorte.enum';
import {
  FechaInicioCohorteNoEditableException,
  FechasCohorteInvalidasException,
  FechasCohorteNoCoincidenCronogramaException,
  TransicionCohorteInvalidaException,
} from '../../exceptions/cohorte.exceptions';
import type { DatosCohorte } from './cohorte.entity';
import {
  validarCambioFechaInicio,
  validarFechasCohorte,
  validarFechasSegunPlantilla,
  validarTransicionCohorte,
} from './cohorte.entity';

const datos = (inicio: string, fin: string): DatosCohorte => ({
  nombre_cohorte: 'Cohorte',
  fecha_inicio_programa: inicio,
  fecha_fin_programa: fin,
  id_cronograma: 'cronograma',
});

const cohorte = (fechaInicio: string) => ({
  nombre_cohorte: 'Grupo A',
  fecha_inicio_programa: fechaInicio,
});

describe('RF-124 reglas de la cohorte', () => {
  it.each([
    ['2026-01-01', '2026-01-01'],
    ['2026-01-01', '2026-06-30'],
  ])('acepta el programa de %s a %s', (inicio, fin) => {
    expect(() => validarFechasCohorte(datos(inicio, fin))).not.toThrow();
  });

  it('rechaza un programa que termina antes de empezar', () => {
    expect(() =>
      validarFechasCohorte(datos('2026-06-30', '2026-01-01')),
    ).toThrow(FechasCohorteInvalidasException);
  });

  it.each([
    [EstadoCohorte.BORRADOR, EstadoCohorte.ACTIVA],
    [EstadoCohorte.ACTIVA, EstadoCohorte.INACTIVA],
    [EstadoCohorte.INACTIVA, EstadoCohorte.ACTIVA],
  ])('permite la transición %s -> %s', (actual, destino) => {
    expect(() => validarTransicionCohorte(actual, destino)).not.toThrow();
  });

  it.each([
    [EstadoCohorte.BORRADOR, EstadoCohorte.INACTIVA],
    [EstadoCohorte.BORRADOR, EstadoCohorte.BORRADOR],
    [EstadoCohorte.ACTIVA, EstadoCohorte.ACTIVA],
    [EstadoCohorte.ACTIVA, EstadoCohorte.BORRADOR],
    [EstadoCohorte.INACTIVA, EstadoCohorte.BORRADOR],
  ])('rechaza la transición %s -> %s', (actual, destino) => {
    expect(() => validarTransicionCohorte(actual, destino)).toThrow(
      TransicionCohorteInvalidaException,
    );
  });

  describe('cambio de la fecha de inicio', () => {
    const hoy = '2026-12-05';

    it.each([
      ['el programa aún no empieza', '2026-12-06', '2026-12-20'],
      ['la fecha no cambia aunque ya empezó', '2026-12-01', '2026-12-01'],
    ])('lo permite si %s', (_caso, actual, nueva) => {
      expect(() =>
        validarCambioFechaInicio(cohorte(actual), nueva, hoy),
      ).not.toThrow();
    });

    it.each([
      ['empieza hoy', '2026-12-05'],
      ['empezó antes', '2026-12-01'],
    ])('lo rechaza si el programa %s', (_caso, actual) => {
      expect(() =>
        validarCambioFechaInicio(cohorte(actual), '2026-12-30', hoy),
      ).toThrow(FechaInicioCohorteNoEditableException);
    });

    it('nombra la cohorte y su fecha de inicio', () => {
      expect(() =>
        validarCambioFechaInicio(cohorte('2026-12-01'), '2026-12-30', hoy),
      ).toThrow('La cohorte «Grupo A» empezó el 2026-12-01');
    });
  });

  describe('duración según la plantilla del cronograma', () => {
    // Plantilla del 2027-01-01 al 2027-01-29: 28 días.
    const plantilla = {
      nombre: 'Cuatro semanas',
      inicio: '2027-01-01',
      fin: '2027-01-29',
    };

    it.each([
      ['2027-01-01', '2027-01-29'],
      ['2028-02-15', '2028-03-14'], // cruza un 29 de febrero
    ])('acepta el programa de %s a %s', (inicio, fin) => {
      expect(() =>
        validarFechasSegunPlantilla(datos(inicio, fin), plantilla),
      ).not.toThrow();
    });

    it('rechaza otra duración e indica la fecha de fin esperada', () => {
      expect(() =>
        validarFechasSegunPlantilla(
          datos('2027-03-01', '2027-03-31'),
          plantilla,
        ),
      ).toThrow(
        new FechasCohorteNoCoincidenCronogramaException(
          'Cuatro semanas',
          29,
          '2027-03-01',
          '2027-03-29',
        ),
      );
    });
  });
});
