import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { S3AlmacenamientoBrisaAdapter } from './s3-almacenamiento-brisa.adapter';

describe('Almacenamiento privado de las piezas de Brisa', () => {
  const anterior = process.env.AWS_S3_BUCKET;
  const clave = 'brisa/recursos/' + randomUUID() + '.svg';
  const s3 = new S3Client({
    region: 'us-east-1',
    credentials: { accessKeyId: 'fixture', secretAccessKey: 'fixture' },
  });
  const almacenamiento = new S3AlmacenamientoBrisaAdapter(s3);
  const enviar = jest.spyOn(s3, 'send');
  beforeAll(() => {
    process.env.AWS_S3_BUCKET = 'brisa-prueba';
  });
  afterAll(() => {
    jest.restoreAllMocks();
    s3.destroy();
    if (anterior === undefined) delete process.env.AWS_S3_BUCKET;
    else process.env.AWS_S3_BUCKET = anterior;
  });

  it('protege la clave inmutable y entrega una lectura firmada con caché privada', async () => {
    const archivo = {
      buffer: Buffer.from('<svg/>'),
      mimetype: 'image/svg+xml',
    };
    enviar.mockResolvedValueOnce({} as never);
    await almacenamiento.guardar(clave, archivo);
    const comando = enviar.mock.calls[0][0] as PutObjectCommand;
    expect(comando.input).toEqual({
      Bucket: 'brisa-prueba',
      Key: clave,
      Body: archivo.buffer,
      IfNoneMatch: '*',
      ContentType: archivo.mimetype,
      CacheControl: 'private, max-age=300, immutable',
    });
    const url = new URL(await almacenamiento.url(clave));
    expect(url.protocol).toBe('https:');
    expect(url.pathname).toBe('/' + clave);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(url.searchParams.has('X-Amz-Signature')).toBe(true);
    expect(() => almacenamiento.url('cronograma/recursos/otro')).toThrow();
  });

  it('revalida el contenido recuperado y rechaza el objeto demasiado pesado antes de leerlo', async () => {
    const buffer = Buffer.from('svg');
    enviar.mockResolvedValueOnce({
      ContentLength: buffer.length,
      ContentType: 'image/svg+xml',
      Body: { transformToByteArray: () => buffer },
    } as never);
    await expect(almacenamiento.leer(clave)).resolves.toEqual({
      buffer,
      mimetype: 'image/svg+xml',
    });
    const leer = jest.fn();
    enviar.mockResolvedValueOnce({
      ContentLength: 300 * 1024 + 1,
      ContentType: 'image/svg+xml',
      Body: {
        transformToWebStream: () => new ReadableStream(),
        transformToByteArray: leer,
      },
    } as never);
    await expect(almacenamiento.leer(clave)).rejects.toMatchObject({
      estado: 422,
    });
    expect(leer).not.toHaveBeenCalled();
  });
});
