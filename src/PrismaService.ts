import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { AppError } from "./AppError.js";

export class PrismaService extends PrismaClient {
  constructor(connectionString: string | undefined = process.env.DATABASE_URL) {
    if (!connectionString) {
      throw new AppError(500, "DATABASE_URL is not defined");
    }
    super({ adapter: new PrismaPg({ connectionString }) });
  }

  async connect(): Promise<void> {
    await this.$connect();
  }

  async disconnect(): Promise<void> {
    await this.$disconnect();
  }
}
