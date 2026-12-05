import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { serverEnv } from "@/config/env";
import { createClient } from "@/lib/supabase/server";

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return serverEnv.adminEmails.includes(email.trim().toLowerCase());
}

export async function requireAdminUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { ok: false as const, status: 401, error: "Please sign in first." };
  }

  if (!isAdminEmail(user.email)) {
    return {
      ok: false as const,
      status: 403,
      error: "Admin access is restricted to emails configured in ADMIN_EMAILS.",
    };
  }

  return { ok: true as const, user, supabase };
}

export function createAdminServiceClient() {
  if (!serverEnv.supabaseUrl || !serverEnv.supabaseServiceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is required on the server for admin publishing and material uploads. Add it to .env.local."
    );
  }
  return createSupabaseAdminClient(
    serverEnv.supabaseUrl,
    serverEnv.supabaseServiceRoleKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}

export function getStudyMaterialPublicUrl(storagePath: string): string {
  if (!serverEnv.supabaseUrl) return "";
  return `${serverEnv.supabaseUrl}/storage/v1/object/public/study-materials/${storagePath}`;
}
