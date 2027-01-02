import { Inject, Injectable } from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { S3_CLIENT } from '../../../cronograma/infrastructure/storage/s3-client.provider';
import { AlmacenamientoBrisaPort } from '../../application/ports/archivos-brisa.port';
import {
  type Archivo,
  errorGuardar,
  errorPeso,
} from '../../domain/policies/recursos-brisa.policy';

@Injectable()
export class S3AlmacenamientoBrisaAdapter implements AlmacenamientoBrisaPort {
  constructor(@Inject(S3_CLIENT) private readonly s3: S3Client) {}

  private objeto(clave: string) {
    const bucket = process.env.AWS_S3_BUCKET?.trim();
    if (
      !bucket ||
      !/^brisa\/recursos\/[a-f0-9-]{36}\.(svg|webp|png)$/.test(clave)
    )
      throw errorGuardar();
    return { Bucket: bucket, Key: clave };
  }

  async guardar(clave: string, archivo: Archivo): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        ...this.objeto(clave),
        Body: archivo.buffer,
        ContentType: archivo.mimetype,
        CacheControl: 'private, max-age=300, immutable',
        IfNoneMatch: '*',
      }),
    );
  }

  async eliminar(clave: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand(this.objeto(clave)));
  }

  async leer(clave: string): Promise<Archivo> {
    const objeto = await this.s3.send(new GetObjectCommand(this.objeto(clave)));
    if (!objeto.Body || !objeto.ContentType || !objeto.ContentLength)
      throw errorGuardar();
    if (objeto.ContentLength > 300 * 1024) {
      await objeto.Body.transformToWebStream()
        .cancel()
        .catch(() => undefined);
      throw errorPeso();
    }
    const buffer = Buffer.from(await objeto.Body.transformToByteArray());
    if (buffer.length !== objeto.ContentLength) throw errorGuardar();
    return { buffer, mimetype: objeto.ContentType };
  }

  url(clave: string): Promise<string> {
    return getSignedUrl(this.s3, new GetObjectCommand(this.objeto(clave)), {
      expiresIn: 900,
    });
  }
}
