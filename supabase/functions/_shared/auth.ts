// Checks that the caller is a signed-in admin or staff user.
// Returns null if not, so each route can answer 401.
import { createClient } from "npm:@supabase/supabase-js@2";

export async function requireStaff(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return null;

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return null;

  // Service-role client: used only on the server, never sent to the browser
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["admin", "staff"].includes(profile.role)) return null;

  return { user, role: profile.role as string, admin };
}
