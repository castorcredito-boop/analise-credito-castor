import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/**
 * Cliente sem tipagem para as tabelas das abas novas (Dashboard, CNPJs, Informações comerciais).
 * Elas ainda não estão em src/integrations/supabase/types.ts, que é gerado automaticamente.
 * Banco: drizzle/migrations/0002_painel_abas.sql.
 */
export const db = supabase as unknown as SupabaseClient;
