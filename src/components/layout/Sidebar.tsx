"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Cable,
  CalendarDays,
  Columns3,
  Film,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  TableProperties,
  type LucideIcon,
} from "lucide-react";
import type { ContentItemWithPlatforms } from "@/types/content";
import { NewContentModal } from "@/components/board/NewContentModal";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/board", label: "Board", icon: Columns3 },
      { href: "/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/content", label: "Content", icon: Film },
      { href: "/list", label: "Library", icon: TableProperties },
    ],
  },
  {
    label: "Channels",
    items: [{ href: "/settings", label: "Connections", icon: Cable }],
  },
];

export function getActiveNavLabel(pathname: string): string {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
        return item.label;
      }
    }
  }
  return "Content Studio";
}

export function StudioMark({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="5"
        y="2.5"
        width="14"
        height="19"
        rx="3"
        stroke="var(--text-primary)"
        strokeWidth="1.75"
      />
      <rect x="8" y="5.5" width="8" height="2" rx="1" fill="var(--accent-primary)" />
      <path d="M10.25 10.5L14.5 13L10.25 15.5V10.5Z" fill="var(--text-primary)" />
    </svg>
  );
}

function getEmailInitials(email: string): string {
  const trimmed = email.trim();
  if (!trimmed) return "CS";
  const local = trimmed.split("@")[0] ?? trimmed;
  return local.slice(0, 2).toUpperCase();
}

export interface SidebarProps {
  ownerEmail: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobile?: boolean;
  onNavigate?: () => void;
}

export function Sidebar({
  ownerEmail,
  collapsed,
  onToggleCollapse,
  mobile = false,
  onNavigate,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [newContentOpen, setNewContentOpen] = useState(false);

  const isCollapsed = !mobile && collapsed;

  function handleContentCreated(item: ContentItemWithPlatforms) {
    setNewContentOpen(false);
    onNavigate?.();
    router.push(`/content/${item.id}`);
    router.refresh();
  }

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(null);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setSignOutError("Could not sign out. Try again.");
        setSigningOut(false);
        return;
      }
      onNavigate?.();
      router.push("/login");
      router.refresh();
    } catch {
      setSignOutError("Network error while signing out. Try again.");
      setSigningOut(false);
    }
  }

  return (
    <div className="flex h-full flex-col bg-surface text-text-primary">
      {!mobile ? (
        <div
          className={[
            "border-b border-border-subtle shrink-0",
            isCollapsed
              ? "flex flex-col items-center gap-2 px-2 py-3"
              : "flex items-center justify-between gap-2 px-4 py-3.5",
          ].join(" ")}
        >
          <Link
            href="/board"
            aria-label="Content Studio home"
            title="Content Studio"
            className={[
              "inline-flex items-center gap-2.5 rounded-[8px] min-h-10 transition-colors duration-150 ease-out hover:text-accent",
              isCollapsed ? "justify-center px-1.5" : "min-w-0 pr-1",
            ].join(" ")}
          >
            <StudioMark size={22} />
            {!isCollapsed ? (
              <span className="truncate text-sm font-semibold tracking-[-0.01em] text-text-primary">
                Content Studio
              </span>
            ) : null}
          </Link>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!isCollapsed}
            aria-controls="studio-primary-nav"
            aria-label={
              isCollapsed ? "Expand sidebar navigation" : "Collapse sidebar navigation"
            }
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-transparent text-text-secondary transition-colors duration-150 ease-out hover:bg-elevated hover:text-text-primary"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
      ) : null}

      <div className="shrink-0 px-2.5 pt-3.5">
        <button
          type="button"
          onClick={() => setNewContentOpen(true)}
          aria-label={isCollapsed ? "New content" : undefined}
          title={isCollapsed ? "New content" : undefined}
          className={[
            "flex w-full items-center rounded-[8px] bg-accent text-sm font-semibold text-accent-ink transition-colors duration-150 ease-out hover:bg-accent-hover active:scale-[0.99]",
            mobile ? "min-h-11 justify-center gap-2 px-3" : "min-h-10",
            !mobile && isCollapsed
              ? "justify-center px-0"
              : !mobile
                ? "justify-center gap-2 px-3"
                : "",
          ].join(" ")}
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          {isCollapsed ? (
            <span className="sr-only">New content</span>
          ) : (
            <span>New Content</span>
          )}
        </button>
      </div>

      <nav
        id={mobile ? "mobile-primary-nav" : "studio-primary-nav"}
        aria-label="Primary studio navigation"
        className="flex-1 overflow-y-auto px-2.5 py-4"
      >
        <div className="flex flex-col gap-5">
          {NAV_GROUPS.map((group, groupIndex) => (
            <div key={group.label} className="flex flex-col gap-1">
              {isCollapsed ? (
                groupIndex > 0 ? (
                  <div
                    className="mx-2 my-1 border-t border-border-subtle"
                    aria-hidden="true"
                  />
                ) : null
              ) : (
                <p className="px-2.5 pb-1 text-xs font-medium leading-[1.3] text-text-muted">
                  {group.label}
                </p>
              )}

              <ul className="flex flex-col gap-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={isActive ? "page" : undefined}
                        aria-label={isCollapsed ? item.label : undefined}
                        title={isCollapsed ? item.label : undefined}
                        className={[
                          "relative flex items-center rounded-[8px] transition-colors duration-150 ease-out",
                          mobile ? "min-h-11 px-3 gap-3" : "min-h-10",
                          !mobile && isCollapsed
                            ? "justify-center px-0"
                            : !mobile
                              ? "px-3 gap-3"
                              : "",
                          isActive
                            ? "bg-elevated text-text-primary font-semibold"
                            : "text-text-secondary font-medium hover:bg-elevated/70 hover:text-text-primary",
                        ].join(" ")}
                      >
                        {isActive ? (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-[2px] bg-accent"
                          />
                        ) : null}
                        <Icon
                          className={[
                            "h-[18px] w-[18px] shrink-0",
                            isActive ? "text-text-primary" : "text-text-secondary",
                          ].join(" ")}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {isCollapsed ? (
                          <span className="sr-only">{item.label}</span>
                        ) : (
                          <span className="truncate text-sm">{item.label}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      <footer className="border-t border-border-subtle p-3 shrink-0">
        {!isCollapsed ? (
          <div className="mb-2.5 px-1.5">
            <p className="text-xs font-medium text-text-muted">Owner account</p>
            <p
              className="mt-0.5 truncate text-xs text-text-secondary"
              title={ownerEmail || undefined}
            >
              {ownerEmail || "Signed in"}
            </p>
          </div>
        ) : (
          <div
            className="mb-2 flex justify-center"
            title={ownerEmail || "Signed in"}
          >
            <span
              aria-label={
                ownerEmail ? `Signed in as ${ownerEmail}` : "Signed in owner"
              }
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-border-subtle bg-elevated font-mono text-xs font-medium text-text-secondary"
            >
              {getEmailInitials(ownerEmail)}
            </span>
          </div>
        )}

        {signOutError ? (
          <p
            role="alert"
            className={[
              "mb-2 rounded-[6px] border border-status-failed-border bg-status-failed-bg px-2.5 py-1.5 text-xs text-status-failed-fg",
              isCollapsed ? "sr-only" : "",
            ].join(" ")}
          >
            {signOutError}
          </p>
        ) : null}

        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          aria-busy={signingOut || undefined}
          aria-label={isCollapsed ? "Sign out" : undefined}
          title={isCollapsed ? "Sign out" : undefined}
          className={[
            "flex w-full items-center rounded-[8px] border border-border-control bg-elevated text-sm font-medium text-text-primary transition-colors duration-150 ease-out enabled:hover:bg-elevated-hover enabled:hover:border-border-control-hover enabled:active:scale-[0.99] disabled:opacity-50",
            mobile ? "min-h-11 justify-center gap-2 px-3" : "min-h-10",
            !mobile && isCollapsed ? "justify-center px-0" : !mobile ? "justify-center gap-2 px-3" : "",
          ].join(" ")}
        >
          <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {isCollapsed ? (
            <span className="sr-only">Sign out</span>
          ) : (
            <span>{signingOut ? "Signing out..." : "Sign out"}</span>
          )}
        </button>
      </footer>

      <NewContentModal
        open={newContentOpen}
        onClose={() => setNewContentOpen(false)}
        onCreated={handleContentCreated}
      />
    </div>
  );
}
