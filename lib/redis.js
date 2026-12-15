import { Redis } from "@upstash/redis";

// The Vercel Marketplace integration provides KV_REST_API_URL and
// KV_REST_API_TOKEN. Redis.fromEnv() supports those names.
export const redis = Redis.fromEnv();
