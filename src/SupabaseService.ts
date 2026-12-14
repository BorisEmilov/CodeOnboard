import "dotenv/config";
import { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "./AppError.js";

export class SupabaseService extends SupabaseClient {
  constructor(
    url: string | undefined = process.env.SUPABASE_URL,
    key: string | undefined = process.env.SUPABASE_SERVICE_ROLE_KEY,
  ) {
    if (!url || !key) {
      throw new AppError(500, "Supabase credentials are not defined");
    }
    super(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  // Borra los documentos (y sus chunks por ON DELETE CASCADE) de los archivos indicados.
  // En lotes para no superar el límite de longitud de la URL de PostgREST.
  async deleteDocuments(fileIds: string[], userId: string): Promise<void> {
    const BATCH = 100;
    for (let i = 0; i < fileIds.length; i += BATCH) {
      const { error } = await this.from("documents")
        .delete()
        .in("id", fileIds.slice(i, i + BATCH))
        .eq("user_id", userId);
      if (error) throw new AppError(502, "Error deleting vectors");
    }
  }
}
