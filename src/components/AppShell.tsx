"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  AlarmClock,
  BarChart3,
  Bell,
  BookOpen,
  FileText,
  GraduationCap,
  History,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ShieldCheck,
  Sun,
  Target,
  User,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";

export interface AppUserSummary {
  id: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
}

interface AppShellProps {
  user: AppUserSummary | null;
  isAdmin?: boolean;
  recentAnalyses?: Array<{ id: string; title: string | null }>;
  recentChats?: Array<{ id: string; title: string | null }>;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "Ask AI", icon: MessageSquare },
  { href: "/pyq-analyzer", label: "PYQ Analyzer", icon: BarChart3 },
  { href: "/pre-analyzed", label: "Pre-analyzed Papers", icon: FileText },
  { href: "/notes-videos", label: "Notes & Videos", icon: BookOpen },
  { href: "/target-planner", label: "Target Planner", icon: Target },
  { href: "/reminders", label: "Reminders", icon: AlarmClock },
];

export function AppShell({
  user,
  isAdmin = false,
  recentAnalyses = [],
  recentChats = [],
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const handleSignOut = async () => {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    } catch {
      router.push("/login");
    }
  };

  const toggleTheme = () => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  const initials = (user?.displayName || "ST")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Collapsible Left Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex flex-col justify-between bg-[var(--bg-sidebar)] border-r border-[var(--border-color)] transition-all duration-200 lg:static shrink-0",
          mobileOpen ? "translate-x-0 w-64 p-3" : "-translate-x-full lg:translate-x-0",
          desktopCollapsed ? "lg:w-0 lg:p-0 lg:overflow-hidden lg:border-r-0" : "lg:w-64 lg:p-3"
        )}
      >
        <div className="flex flex-col gap-3 overflow-y-auto min-h-0">
          {/* Brand */}
          <div className="flex items-center justify-between px-2 py-1">
            <Link
              href="/"
              className="flex items-center gap-2.5 min-w-0"
              onClick={() => setMobileOpen(false)}
            >
              <div className="w-9 h-9 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  BCS515B Study Coach
                </div>
                <div className="text-[11px] font-medium text-[var(--text-muted)] truncate">
                  VTU AI Exam Prep
                </div>
              </div>
            </Link>
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* New Chat CTA */}
          <Link
            href="/?new=1"
            onClick={() => setMobileOpen(false)}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-primary)] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New chat</span>
          </Link>

          {/* Primary Navigation */}
          <nav aria-label="Main navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm transition-colors",
                    isActive
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] font-semibold border border-[var(--border-color)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] font-medium"
                  )}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Recent Chats & Analyses */}
          <div className="pt-3 border-t border-[var(--border-color)]">
            <div className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Recent Chats
            </div>
            {recentChats.length > 0 || recentAnalyses.length > 0 ? (
              <div className="flex flex-col gap-0.5">
                {recentChats.slice(0, 5).map((chat) => (
                  <Link
                    key={chat.id}
                    href={`/?session=${chat.id}`}
                    onClick={() => setMobileOpen(false)}
                    className="w-full min-h-[38px] px-3 rounded-xl text-left flex items-center gap-2.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] text-xs font-medium transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{chat.title || "Chat"}</span>
                  </Link>
                ))}
                {recentAnalyses.slice(0, 3).map((item) => (
                  <Link
                    key={item.id}
                    href={`/pyq-analyzer/results/${item.id}`}
                    onClick={() => setMobileOpen(false)}
                    className="w-full min-h-[38px] px-3 rounded-xl text-left flex items-center gap-2.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] text-xs font-medium transition-colors"
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {item.title || "PYQ Analysis"}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="px-3 py-1 text-xs text-[var(--text-muted)]">
                Your recent chats &amp; analyses appear here.
              </p>
            )}
          </div>
        </div>

        {/* Pinned Footer */}
        <div className="pt-2 border-t border-[var(--border-color)] flex flex-col gap-1">
          {isAdmin && (
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className={cn(
                "min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors",
                pathname.startsWith("/admin")
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-color)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              )}
            >
              <ShieldCheck className="w-[18px] h-[18px] shrink-0" />
              <span className="truncate">Admin</span>
            </Link>
          )}
          <Link
            href="/profile"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors",
              pathname === "/profile"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-color)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            )}
          >
            <User className="w-[18px] h-[18px] shrink-0" />
            <span className="truncate">My Profile</span>
          </Link>

          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors w-full text-left cursor-pointer"
            >
              <LogOut className="w-[18px] h-[18px] shrink-0" />
              <span>Sign out</span>
            </button>
          ) : (
            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <LogIn className="w-[18px] h-[18px] shrink-0" />
              <span>Sign in with Google</span>
            </Link>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Navigation Bar */}
        <header className="h-14 px-4 md:px-6 border-b border-[var(--border-color)] bg-[var(--bg-canvas)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setDesktopCollapsed((prev) => !prev)}
              className="hidden lg:flex min-w-[44px] min-h-[44px] -ml-2 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              {desktopCollapsed ? (
                <PanelLeftOpen className="w-5 h-5" />
              ) : (
                <PanelLeftClose className="w-5 h-5" />
              )}
            </button>
            <span className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              BCS515B Study Coach
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Link
              href="/reminders"
              aria-label="Reminders and notifications"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <Bell className="w-5 h-5" />
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {mounted && resolvedTheme === "dark" ? (
                <Sun className="w-5 h-5" />
              ) : (
                <Moon className="w-5 h-5" />
              )}
            </button>

            {user ? (
              <Link
                href="/profile"
                aria-label="My Profile"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full"
              >
                {user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.avatarUrl}
                    alt={user.displayName}
                    className="w-8 h-8 rounded-full object-cover border border-[var(--border-color)]"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[var(--bg-chip)] border border-[var(--border-color)] flex items-center justify-center text-xs font-semibold text-[var(--text-primary)]">
                    {initials}
                  </div>
                )}
              </Link>
            ) : (
              <Link
                href="/login"
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--btn-primary)] text-[var(--btn-primary-text)] text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--btn-primary-hover)]"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in</span>
              </Link>
            )}
          </div>
        </header>

        {/* Main Content */}
        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
