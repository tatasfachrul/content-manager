"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import {
  Sidebar,
  StudioMark,
  getActiveNavLabel,
} from "@/components/layout/Sidebar";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface AppShellProps {
  ownerEmail: string;
  children: ReactNode;
}

export function AppShell({ ownerEmail, children }: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const wasMobileOpenRef = useRef(false);

  const activeRouteLabel = getActiveNavLabel(pathname);

  const closeMobileDrawer = useCallback(() => {
    setMobileOpen(false);
  }, []);

  // Reset transient mobile drawer if Next.js 16 Activity hides this tree.
  useLayoutEffect(() => {
    return () => {
      setMobileOpen(false);
    };
  }, []);

  useEffect(() => {
    if (!mobileOpen) {
      if (wasMobileOpenRef.current) {
        wasMobileOpenRef.current = false;
        triggerRef.current?.focus();
      }
      return;
    }

    wasMobileOpenRef.current = true;
    const drawer = drawerRef.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    if (drawer) {
      const focusables = drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        drawer.focus();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }

      if (event.key !== "Tab" || !drawer) return;

      const focusables = Array.from(
        drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-canvas text-text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-accent focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-accent-ink"
      >
        Skip to main content
      </a>

      <aside
        aria-label="Studio sidebar"
        className={[
          "hidden lg:flex lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-dvh border-r border-border-subtle bg-surface transition-[width] duration-150 ease-out",
          collapsed ? "lg:w-16" : "lg:w-56",
        ].join(" ")}
      >
        <Sidebar
          ownerEmail={ownerEmail}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((prev) => !prev)}
        />
      </aside>

      <header className="lg:hidden sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface px-3">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav-drawer"
          aria-label="Open navigation menu"
          className="inline-flex min-h-11 items-center gap-2 rounded-[8px] border border-border-control bg-elevated px-3 text-sm font-medium text-text-primary transition-colors duration-150 ease-out active:scale-[0.99]"
        >
          <Menu className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Menu</span>
        </button>

        <div className="flex min-w-0 items-center gap-2">
          <StudioMark size={20} />
          <span className="truncate text-sm font-semibold text-text-primary">
            {activeRouteLabel}
          </span>
        </div>
      </header>

      {mobileOpen ? (
        <div
          className="lg:hidden fixed inset-0 z-40 flex bg-[#0B0C0E]/80"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeMobileDrawer();
            }
          }}
        >
          <div
            ref={drawerRef}
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Studio navigation"
            tabIndex={-1}
            className="flex h-full w-[280px] max-w-[85vw] flex-col border-r border-border-subtle bg-surface"
          >
            <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <StudioMark size={20} />
                <span className="truncate text-sm font-semibold text-text-primary">
                  Content Studio
                </span>
              </div>
              <button
                type="button"
                onClick={closeMobileDrawer}
                aria-label="Close navigation menu"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[8px] text-text-secondary transition-colors duration-150 ease-out hover:bg-elevated hover:text-text-primary"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1">
              <Sidebar
                mobile
                ownerEmail={ownerEmail}
                collapsed={false}
                onToggleCollapse={() => {}}
                onNavigate={closeMobileDrawer}
              />
            </div>
          </div>
        </div>
      ) : null}

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
      >
        {children}
      </main>
    </div>
  );
}
