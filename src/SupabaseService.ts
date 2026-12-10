import "dotenv/config";
import { SupabaseClient } from "@supabase/supabase-js";

export class SupabaseService extends SupabaseClient {
  constructor(
    url: string | undefined = process.env.SUPABASE_URL,
    key: string | undefined = process.env.SUPABASE_SERVICE_ROLE_KEY,
  ) {
    if (!url || !key) {
      throw new Error("SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY deben estar definidas");
    }
    super(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
}
