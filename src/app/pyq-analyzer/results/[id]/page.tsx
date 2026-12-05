import React from "react";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { PyqResultsWorkspace } from "@/components/pyq/PyqResultsWorkspace";

export const dynamic = "force-dynamic";

export default async function PyqResultsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user, isAdmin, recentAnalyses } = await getAppShellContext();

  return (
    <AppShell user={user} isAdmin={isAdmin} recentAnalyses={recentAnalyses}>
      <PyqResultsWorkspace analysisId={id} />
    </AppShell>
  );
}
