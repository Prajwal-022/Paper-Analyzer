import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { AdminWorkspace } from "@/components/admin/AdminWorkspace";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { user, isAdmin, recentAnalyses, recentChats } =
    await getAppShellContext();

  return (
    <AppShell
      user={user}
      isAdmin={isAdmin}
      recentAnalyses={recentAnalyses}
      recentChats={recentChats}
    >
      {isAdmin ? (
        <AdminWorkspace />
      ) : (
        <div className="max-w-[760px] mx-auto px-4 md:px-6 py-10">
          <Card>
            <CardContent className="p-6 flex flex-col gap-3">
              <h1 className="text-xl font-semibold">Admin access required</h1>
              <p className="text-sm text-[var(--text-secondary)]">
                This page is restricted to administrator emails listed in{" "}
                <code>ADMIN_EMAILS</code>.
              </p>
              <div>
                <Link
                  href="/"
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-sm font-medium inline-flex items-center"
                >
                  Back to Home
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
