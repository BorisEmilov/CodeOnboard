import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

export class PrismaService extends PrismaClient {
  constructor(connectionString: string | undefined = process.env.DATABASE_URL) {
    if (!connectionString) {
      throw new Error("DATABASE_URL no está definida");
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
