import "dotenv/config";
import { createClient } from "redis";

export class RedisService {
  readonly client: ReturnType<typeof createClient>;

  constructor(url: string = process.env.REDIS_URL ?? "redis://localhost:6379") {
    this.client = createClient({ url });
    this.client.on("error", (err) => console.error("Redis error:", err));
  }

  async connect(): Promise<void> {
    if (!this.client.isOpen) await this.client.connect();
  }

  async disconnect(): Promise<void> {
    if (this.client.isOpen) await this.client.quit();
  }

  async get<T>(key: string): Promise<T | null> {
    const value = await this.client.get(key);
    return value === null ? null : (JSON.parse(value) as T);
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    const json = JSON.stringify(value);
    if (ttlSeconds) {
      await this.client.set(key, json, { EX: ttlSeconds });
    } else {
      await this.client.set(key, json);
    }
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }
}
