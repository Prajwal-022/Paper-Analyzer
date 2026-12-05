import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { getAppShellContext } from "@/lib/supabase/session";
import { SUBJECT_CONFIG } from "@/config/subject";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { user, isAdmin, examDate, todayTask, recentAnalyses, recentChats } =
    await getAppShellContext();

  return (
    <AppShell
      user={user}
      isAdmin={isAdmin}
      recentAnalyses={recentAnalyses}
      recentChats={recentChats}
    >
      <div className="max-w-[760px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Profile</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Account details and VTU BCS515B subject overview.
          </p>
        </div>

        <Card>
          <CardContent className="p-5 flex flex-col gap-4">
            {user ? (
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3">
                  {user.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.avatarUrl}
                      alt={user.displayName}
                      className="w-12 h-12 rounded-full object-cover border border-[var(--border-color)]"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-[var(--bg-chip)] flex items-center justify-center font-semibold">
                      {user.displayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="font-semibold text-base">
                      {user.displayName}
                    </div>
                    <div className="text-sm text-[var(--text-secondary)]">
                      {user.email}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="subtle">Google Account</Badge>
                  <Link
                    href="/onboarding"
                    className="min-h-[36px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-sidebar)] hover:bg-[var(--bg-subtle)] text-xs font-medium inline-flex items-center"
                  >
                    Edit study setup
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <div className="font-semibold text-base">Not signed in</div>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Sign in with Google to save your uploaded papers and PYQ
                    analyses.
                  </p>
                </div>
                <Link
                  href="/login"
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-sm font-medium inline-flex items-center"
                >
                  Sign in with Google
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        {user && (
          <Card>
            <CardContent className="p-5 flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h2 className="text-base font-semibold">Study Plan &amp; Exam Date</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {examDate
                    ? `Exam date: ${examDate}`
                    : "No exam date set yet."}
                  {todayTask
                    ? ` · Next task: Module ${todayTask.module} (${todayTask.topic})`
                    : ""}
                </p>
              </div>
              <Link
                href="/onboarding"
                className="min-h-[40px] px-4 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-xs font-medium inline-flex items-center"
              >
                Update onboarding &amp; plan
              </Link>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="p-5 flex flex-col gap-3">
            <h2 className="text-base font-semibold">
              {SUBJECT_CONFIG.code} — {SUBJECT_CONFIG.name}
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {SUBJECT_CONFIG.semester}th Semester · {SUBJECT_CONFIG.scheme}{" "}
              Scheme · {SUBJECT_CONFIG.credits} Credits · Textbook:{" "}
              {SUBJECT_CONFIG.textbook}
            </p>
            <div className="grid gap-2 pt-2">
              {SUBJECT_CONFIG.modules.map((mod) => (
                <div
                  key={mod.id}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-sidebar)] p-3"
                >
                  <div className="text-sm font-semibold">{mod.title}</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {mod.syllabusSummary}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
