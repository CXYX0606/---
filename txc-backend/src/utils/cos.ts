// utils/cos.ts —— 腾讯云 COS 封装（可选接口）
// upload 转存并返回公网 URL，SecretId/SecretKey 仅服务端

import COS from "cos-nodejs-sdk-v5";
import { loadConfig } from "../config/loader.js";
import { randomUUID } from "crypto";

let cosClient: COS | null = null;

function getClient(): COS {
  if (cosClient) return cosClient;
  const config = loadConfig();
  if (!config.cos.secretId || !config.cos.secretKey) {
    throw new Error("COS 未配置");
  }
  cosClient = new COS({
    SecretId: config.cos.secretId,
    SecretKey: config.cos.secretKey,
  });
  return cosClient;
}

// 上传文件到 COS，返回公网 URL
export async function uploadToCos(buffer: Buffer, mimeType: string): Promise<{ url: string; key: string }> {
  const config = loadConfig();
  if (!config.cos.bucket) throw new Error("COS 桶未配置");

  const ext = mimeType === "image/jpeg" ? ".jpg" : mimeType === "image/png" ? ".png" : mimeType === "image/webp" ? ".webp" : ".bin";
  const key = `uploads/${new Date().toISOString().slice(0, 10)}/${randomUUID()}${ext}`;

  return new Promise((resolve, reject) => {
    getClient().putObject({
      Bucket: config.cos.bucket,
      Region: config.cos.region,
      Key: key,
      Body: buffer,
      ContentType: mimeType,
    }, (err) => {
      if (err) return reject(err);
      const url = `https://${config.cos.bucket}.cos.${config.cos.region}.myqcloud.com/${key}`;
      resolve({ url, key });
    });
  });
}