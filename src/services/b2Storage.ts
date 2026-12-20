import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../env.js';

const endpoint = env.AWS_ENDPOINT_URL_S3 || env.B2_ENDPOINT;
const region = env.AWS_ENDPOINT_URL_S3 ? env.AWS_REGION : env.B2_REGION;
const accessKeyId = env.AWS_ACCESS_KEY_ID || env.B2_KEY_ID;
const secretAccessKey = env.AWS_SECRET_ACCESS_KEY || env.B2_APP_KEY;
const bucket = env.AWS_ENDPOINT_URL_S3 ? env.S3_BUCKET : env.B2_BUCKET;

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
      })
    : null;

export async function createPresignedUploadUrl(
  userId: string,
  kind: 'avatar' | 'facebank',
  contentType = 'image/webp'
): Promise<{ uploadUrl: string; objectKey: string }> {
  if (!s3Client) {
    throw new Error('S3-compatible object storage credentials are not configured.');
  }
  const objectKey = `users/${userId}/${kind}/${Date.now()}.webp`;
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
    throw new Error('S3-compatible object storage credentials are not configured.');
  }
  const cmd = new GetObjectCommand({
    Bucket: bucket,
    Key: objectKey,
  });
  return getSignedUrl(s3Client, cmd, { expiresIn: 300 });
}

export async function purgeUserMedia(userId: string): Promise<void> {
  if (!s3Client) return;
  const listed = await s3Client.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: `users/${userId}/`,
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
}
