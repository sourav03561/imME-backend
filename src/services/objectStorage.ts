import { randomUUID } from 'node:crypto';
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../env.js';

const endpoint = env.AWS_ENDPOINT_URL_S3;
const region = env.AWS_REGION;
const accessKeyId = env.AWS_ACCESS_KEY_ID;
const secretAccessKey = env.AWS_SECRET_ACCESS_KEY;
const bucket = env.S3_BUCKET;

const s3Client =
  endpoint && accessKeyId && secretAccessKey
    ? new S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
        forcePathStyle: true,
        // A presigned PUT has no body yet. Don't sign an empty-body CRC32.
        requestChecksumCalculation: 'WHEN_REQUIRED',
      })
    : null;

const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function newMediaKey(
  userId: string,
  kind: 'avatar' | 'facebank',
  type: keyof typeof extensions
) {
  return `users/${userId}/${kind}/${randomUUID()}.${extensions[type]}`;
}

export function storageConfigured() {
  return s3Client !== null;
}

export async function storeImage(objectKey: string, contentType: string, body: Buffer) {
  if (!s3Client) throw new Error('Storage unavailable');
  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: contentType,
      Body: body,
    })
  );
}

export async function createPresignedUploadUrl(objectKey: string, contentType: string) {
  if (!s3Client) throw new Error('Storage unavailable');
  const cmd = new PutObjectCommand({
    Bucket: bucket,
    Key: objectKey,
    ContentType: contentType,
  });
  const uploadUrl = await getSignedUrl(s3Client, cmd, { expiresIn: 60 });
  return { uploadUrl, objectKey };
}

export async function createPresignedViewUrl(objectKey: string): Promise<string> {
  if (!s3Client) {
    throw new Error('Neon Object Storage credentials are not configured.');
  }
  const cmd = new GetObjectCommand({
    Bucket: bucket,
    Key: objectKey,
  });
  return getSignedUrl(s3Client, cmd, { expiresIn: 300 });
}

export async function purgeUserMedia(userId: string): Promise<void> {
  if (!s3Client) return;
  let continuationToken: string | undefined;
  do {
    const listed = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: `users/${userId}/`,
        ContinuationToken: continuationToken,
      })
    );
    const objects = (listed.Contents ?? [])
      .map((item) => item.Key)
      .filter((key): key is string => Boolean(key))
      .map((Key) => ({ Key }));

    if (objects.length > 0) {
      await s3Client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: objects },
        })
      );
    }
    continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (continuationToken);
}
