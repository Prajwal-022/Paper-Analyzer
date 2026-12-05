import React from "react";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { PyqReviewWorkspace } from "@/components/pyq/PyqReviewWorkspace";

export const dynamic = "force-dynamic";

export default async function PyqReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user, isAdmin, recentAnalyses } = await getAppShellContext();

  return (
    <AppShell user={user} isAdmin={isAdmin} recentAnalyses={recentAnalyses}>
      <PyqReviewWorkspace paperId={id} />
    </AppShell>
  );
}
