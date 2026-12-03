// utils/jwt.ts —— JWT 签发与校验（自建双令牌，等价 Supabase Auth）
// accessToken 1h，refreshToken 30d

import jwt from "jsonwebtoken";
import { loadConfig } from "../config/loader.js";

export interface JwtPayload {
  sub: string;
  role: "user" | "admin";
  sid?: string;
  app_metadata: { role: "user" | "admin" };
}

const ACCESS_EXPIRES = "1h";
const REFRESH_EXPIRES = "30d";

export function signAccessToken(payload: JwtPayload): string {
  const config = loadConfig();
  return jwt.sign(payload, config.jwtSecret, { expiresIn: ACCESS_EXPIRES });
}

export function signRefreshToken(payload: JwtPayload): string {
  const config = loadConfig();
  return jwt.sign(payload, config.jwtSecret, { expiresIn: REFRESH_EXPIRES });
}

export function signTokens(payload: JwtPayload): { accessToken: string; refreshToken: string; expiresIn: number } {
  return {
    accessToken: signAccessToken(payload),
    refreshToken: signRefreshToken(payload),
    expiresIn: 3600,
  };
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    const config = loadConfig();
    const decoded = jwt.verify(token, config.jwtSecret) as JwtPayload;
    if (!decoded.sub || !decoded.app_metadata) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function decodeToken(token: string): JwtPayload | null {
  try {
    return jwt.decode(token) as JwtPayload;
  } catch {
    return null;
  }
}