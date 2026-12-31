import { SaxesParser } from 'saxes';
import {
  ErrorRecurso,
  errorFormato,
} from '../../domain/policies/recursos-brisa.policy';

const elementos = new Set(
  'svg g defs path rect circle ellipse line polygon polyline clipPath mask linearGradient radialGradient stop use symbol title desc'.split(
    ' ',
  ),
);
const atributos = new Set(
  'xmlns xmlns:xlink id viewBox width height x y x1 x2 y1 y2 cx cy r rx ry d points transform fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity opacity clip-path clip-rule mask gradientUnits gradientTransform offset stop-color stop-opacity fx fy href xlink:href preserveAspectRatio class version display visibility'.split(
    ' ',
  ),
);
const referencia = /^#[a-zA-Z_][\w.-]*$/;
const inseguro = () =>
  new ErrorRecurso(
    422,
    'El SVG contiene elementos o referencias no permitidos.',
  );

export function validarSvg(buffer: Buffer): string {
  let lienzo = '';
  let profundidad = 0;
  let nodos = 0;
  const parser = new SaxesParser();
  parser.on('doctype', () => {
    throw inseguro();
  });
  parser.on('processinginstruction', () => {
    throw inseguro();
  });
  parser.on('cdata', () => {
    throw inseguro();
  });
  parser.on('text', (texto) => {
    if (texto.trim()) throw inseguro();
  });
  parser.on('opentag', ({ name, attributes }) => {
    if (++nodos > 4000 || ++profundidad > 64 || !elementos.has(name))
      throw inseguro();
    if (profundidad === 1) {
      if (name !== 'svg') throw errorFormato();
      const valores = attributes.viewBox
        ?.trim()
        .split(/[\s,]+/)
        .map(Number);
      if (
        !valores ||
        valores.length !== 4 ||
        !valores.every(Number.isFinite) ||
        valores[2] <= 0 ||
        valores[3] <= 0
      )
        throw new ErrorRecurso(422, 'El SVG debe definir un viewBox válido.');
      lienzo = valores.join(' ');
    } else if (name === 'svg') throw inseguro();

    for (const [clave, valor] of Object.entries(attributes)) {
      if (!atributos.has(clave)) throw inseguro();
      if (clave === 'xmlns' && valor !== 'http://www.w3.org/2000/svg')
        throw inseguro();
      if (clave === 'xmlns:xlink' && valor !== 'http://www.w3.org/1999/xlink')
        throw inseguro();
      if (clave === 'href' || clave === 'xlink:href') {
        if (!referencia.test(valor)) throw inseguro();
      } else if (
        /url\s*\(|[\\]|@import|data:|javascript:/i.test(valor) &&
        !/^url\(#[a-zA-Z_][\w.-]*\)$/.test(valor)
      ) {
        throw inseguro();
      }
    }
  });
  parser.on('closetag', () => {
    profundidad--;
  });
  try {
    parser
      .write(new TextDecoder('utf-8', { fatal: true }).decode(buffer))
      .close();
  } catch (error) {
    if (error instanceof ErrorRecurso) throw error;
    throw inseguro();
  }
  return lienzo;
}
