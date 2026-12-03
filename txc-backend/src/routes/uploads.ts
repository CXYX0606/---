// routes/uploads.ts —— 图片上传路由（可选接口）
// 校验单文件≤5MB、MIME∈{image/jpeg,image/png,image/webp}，转存 COS 返回 {url,key}

import { FastifyInstance } from "fastify";
import { requireUser } from "../middlewares/auth.js";
import { ok, ApiError } from "../utils/response.js";
import { uploadToCos } from "../utils/cos.js";

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function uploadsRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/uploads", async (req, reply) => {
    await requireUser(req);

    // 从 multipart 获取文件
    const data = await req.file();
    if (!data) throw new ApiError("VALIDATION_ERROR", "缺少文件", 400);

    const buffer = await data.toBuffer();
    if (buffer.length > MAX_SIZE) throw new ApiError("PAYLOAD_TOO_LARGE", "文件超过 5MB", 413);
    if (!ALLOWED_MIME.has(data.mimetype)) throw new ApiError("UNSUPPORTED_MEDIA_TYPE", "仅支持 jpeg/png/webp", 415);

    const result = await uploadToCos(buffer, data.mimetype);
    return reply.code(200).send(ok(result));
  });
}