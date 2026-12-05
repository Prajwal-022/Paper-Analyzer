import React from "react";
import { redirect } from "next/navigation";
import { getAppShellContext } from "@/lib/supabase/session";
import { OnboardingWorkspace } from "@/components/onboarding/OnboardingWorkspace";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const { user } = await getAppShellContext();

  if (!user) {
    redirect("/login");
  }

  return <OnboardingWorkspace initialName={user.displayName} />;
}
