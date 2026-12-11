"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  RotateCcw,
} from "lucide-react";
import {
  CalendarEventChip,
  type CalendarEvent,
} from "@/components/calendar/CalendarEventChip";
import { PLATFORM_META, PlatformMark } from "@/components/layout/PlatformBadge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  SOCIAL_PLATFORMS,
  type ContentItemWithPlatforms,
  type SocialPlatform,
} from "@/types/content";

type CalendarViewMode = "month" | "week";

interface CalendarDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

interface CalendarDayCell {
  dateKey: string;
  parts: CalendarDateParts;
  isCurrentMonth: boolean;
  isToday: boolean;
  weekdayIndex: number; // 0 = Mon .. 6 = Sun
}

export interface ScheduleCalendarProps {
  initialItems: ContentItemWithPlatforms[];
  initialDateKey: string;
  initialError?: string | null;
}

const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const PLATFORM_ORDER: Record<SocialPlatform, number> = {
  instagram: 0,
  youtube: 1,
  facebook: 2,
  tiktok: 3,
};

const MAX_VISIBLE_MONTH_CHIPS = 4;

const subscribeNoop = () => () => {};

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function formatDateKey(parts: CalendarDateParts): string {
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

function parseDateKey(dateKey: string): CalendarDateParts {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (
    Number.isFinite(y) &&
    Number.isFinite(m) &&
    Number.isFinite(d) &&
    m >= 1 &&
    m <= 12 &&
    d >= 1 &&
    d <= 31
  ) {
    return { year: y, month: m, day: d };
  }
  return { year: 2026, month: 1, day: 1 };
}

function getClientTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function getClientTodayKey(): string {
  const now = new Date();
  return formatDateKey({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  });
}

function addDays(parts: CalendarDateParts, deltaDays: number): CalendarDateParts {
  const utc = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays, 12, 0, 0)
  );
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

function addMonths(parts: CalendarDateParts, deltaMonths: number): CalendarDateParts {
  const utc = new Date(Date.UTC(parts.year, parts.month - 1 + deltaMonths, 1, 12, 0, 0));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: 1,
  };
}

function getWeekdayMon0(parts: CalendarDateParts): number {
  const jsDay = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0)).getUTCDay();
  return (jsDay + 6) % 7;
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0, 12, 0, 0)).getUTCDate();
}

function buildMonthCells(
  anchor: CalendarDateParts,
  todayKey: string
): CalendarDayCell[] {
  const firstOfMonth: CalendarDateParts = {
    year: anchor.year,
    month: anchor.month,
    day: 1,
  };
  const leadingOffset = getWeekdayMon0(firstOfMonth);
  const daysInMonth = getDaysInMonth(anchor.year, anchor.month);
  const totalCells = Math.ceil((leadingOffset + daysInMonth) / 7) * 7;
  const gridStart = addDays(firstOfMonth, -leadingOffset);

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const parts = addDays(gridStart, i);
    const dateKey = formatDateKey(parts);
    cells.push({
      dateKey,
      parts,
      isCurrentMonth: parts.year === anchor.year && parts.month === anchor.month,
      isToday: dateKey === todayKey,
      weekdayIndex: i % 7,
    });
  }
  return cells;
}

function buildWeekCells(
  anchor: CalendarDateParts,
  todayKey: string
): CalendarDayCell[] {
  const weekdayIndex = getWeekdayMon0(anchor);
  const monday = addDays(anchor, -weekdayIndex);

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 7; i += 1) {
    const parts = addDays(monday, i);
    const dateKey = formatDateKey(parts);
    cells.push({
      dateKey,
      parts,
      isCurrentMonth: parts.month === anchor.month,
      isToday: dateKey === todayKey,
      weekdayIndex: i,
    });
  }
  return cells;
}

function formatPeriodHeading(
  view: CalendarViewMode,
  anchor: CalendarDateParts,
  weekCells: CalendarDayCell[]
): string {
  if (view === "month") {
    return `${MONTH_NAMES[anchor.month - 1]} ${anchor.year}`;
  }

  const first = weekCells[0]?.parts ?? anchor;
  const last = weekCells[6]?.parts ?? anchor;

  if (first.year !== last.year) {
    return `${MONTH_SHORT_NAMES[first.month - 1]} ${first.day}, ${first.year} - ${MONTH_SHORT_NAMES[last.month - 1]} ${last.day}, ${last.year}`;
  }
  if (first.month !== last.month) {
    return `${MONTH_SHORT_NAMES[first.month - 1]} ${first.day} - ${MONTH_SHORT_NAMES[last.month - 1]} ${last.day}, ${last.year}`;
  }
  return `${MONTH_SHORT_NAMES[first.month - 1]} ${first.day} - ${last.day}, ${last.year}`;
}

function formatAgendaDayHeading(cell: CalendarDayCell): string {
  return `${WEEKDAY_SHORT[cell.weekdayIndex]}, ${MONTH_SHORT_NAMES[cell.parts.month - 1]} ${cell.parts.day}`;
}

export function ScheduleCalendar({
  initialItems,
  initialDateKey,
  initialError = null,
}: ScheduleCalendarProps) {
  const router = useRouter();
  const [isRefreshing, startRefreshTransition] = useTransition();

  const detectedTimeZone = useSyncExternalStore(
    subscribeNoop,
    getClientTimeZone,
    () => null
  );
  const clientTodayKey = useSyncExternalStore(
    subscribeNoop,
    getClientTodayKey,
    () => null
  );

  const activeTimeZone = detectedTimeZone ?? "UTC";
  const activeTodayKey = clientTodayKey ?? initialDateKey;

  const [view, setView] = useState<CalendarViewMode>("month");
  const [customAnchor, setCustomAnchor] = useState<CalendarDateParts | null>(null);
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatform[]>([]);
  const [expandedDayKeys, setExpandedDayKeys] = useState<Record<string, boolean>>({});

  const anchorDate = useMemo(
    () => customAnchor ?? parseDateKey(activeTodayKey),
    [customAnchor, activeTodayKey]
  );

  const allEvents = useMemo<CalendarEvent[]>(() => {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: activeTimeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });

    const flattened: CalendarEvent[] = [];

    for (const item of initialItems) {
      const posts = item.platform_posts ?? [];
      for (const post of posts) {
        const isEligible =
          post.enabled ||
          post.status === "scheduled" ||
          post.status === "queued" ||
          post.status === "processing" ||
          post.status === "published" ||
          post.status === "failed";

        const timestampIso = post.scheduled_at ?? post.published_at;
        if (!isEligible || !timestampIso) {
          continue;
        }

        const parsed = new Date(timestampIso);
        const sortMs = parsed.getTime();
        if (Number.isNaN(sortMs)) {
          continue;
        }

        const parts = formatter.formatToParts(parsed);
        const year = parts.find((part) => part.type === "year")?.value ?? "";
        const month = parts.find((part) => part.type === "month")?.value ?? "";
        const day = parts.find((part) => part.type === "day")?.value ?? "";
        const rawHour = parts.find((part) => part.type === "hour")?.value ?? "00";
        const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
        const hour = rawHour === "24" ? "00" : rawHour;

        if (!year || !month || !day) {
          continue;
        }

        flattened.push({
          id: post.id,
          contentId: item.id,
          contentTitle: item.title.trim() || "Untitled content",
          platform: post.platform,
          status: post.status,
          timestampIso,
          localDateKey: `${year}-${month}-${day}`,
          localTimeLabel: `${hour}:${minute}`,
          sortMs,
        });
      }
    }

    flattened.sort((a, b) => {
      if (a.sortMs !== b.sortMs) {
        return a.sortMs - b.sortMs;
      }
      return PLATFORM_ORDER[a.platform] - PLATFORM_ORDER[b.platform];
    });

    return flattened;
  }, [initialItems, activeTimeZone]);

  const monthCells = useMemo(
    () => buildMonthCells(anchorDate, activeTodayKey),
    [anchorDate, activeTodayKey]
  );

  const weekCells = useMemo(
    () => buildWeekCells(anchorDate, activeTodayKey),
    [anchorDate, activeTodayKey]
  );

  const visibleCells = view === "month" ? monthCells : weekCells;

  const visibleDateKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const cell of visibleCells) {
      if (view === "week" || cell.isCurrentMonth) {
        set.add(cell.dateKey);
      }
    }
    return set;
  }, [visibleCells, view]);

  const platformCountsInPeriod = useMemo(() => {
    const counts: Record<SocialPlatform, number> = {
      instagram: 0,
      youtube: 0,
      facebook: 0,
      tiktok: 0,
    };
    for (const event of allEvents) {
      if (visibleDateKeySet.has(event.localDateKey)) {
        counts[event.platform] += 1;
      }
    }
    return counts;
  }, [allEvents, visibleDateKeySet]);

  const filteredEvents = useMemo(() => {
    if (selectedPlatforms.length === 0) {
      return allEvents;
    }
    const allowed = new Set<SocialPlatform>(selectedPlatforms);
    return allEvents.filter((event) => allowed.has(event.platform));
  }, [allEvents, selectedPlatforms]);

  const eventsByDateKey = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of filteredEvents) {
      const existing = map.get(event.localDateKey);
      if (existing) {
        existing.push(event);
      } else {
        map.set(event.localDateKey, [event]);
      }
    }
    return map;
  }, [filteredEvents]);

  const totalUnfilteredInPeriod = useMemo(() => {
    let count = 0;
    for (const event of allEvents) {
      if (visibleDateKeySet.has(event.localDateKey)) {
        count += 1;
      }
    }
    return count;
  }, [allEvents, visibleDateKeySet]);

  const totalVisibleEvents = useMemo(() => {
    let count = 0;
    for (const key of visibleDateKeySet) {
      count += eventsByDateKey.get(key)?.length ?? 0;
    }
    return count;
  }, [visibleDateKeySet, eventsByDateKey]);

  const mobileAgendaDays = useMemo(() => {
    if (view === "week") {
      return weekCells.map((cell) => ({
        cell,
        events: eventsByDateKey.get(cell.dateKey) ?? [],
      }));
    }

    return monthCells
      .filter((cell) => cell.isCurrentMonth)
      .map((cell) => ({
        cell,
        events: eventsByDateKey.get(cell.dateKey) ?? [],
      }))
      .filter((entry) => entry.events.length > 0);
  }, [view, weekCells, monthCells, eventsByDateKey]);

  const closestEventDateKey = useMemo(() => {
    if (filteredEvents.length === 0) {
      return null;
    }
    const upcoming = filteredEvents.find(
      (event) => event.localDateKey >= activeTodayKey
    );
    return (upcoming ?? filteredEvents[filteredEvents.length - 1]).localDateKey;
  }, [filteredEvents, activeTodayKey]);

  const periodHeading = formatPeriodHeading(view, anchorDate, weekCells);

  function handlePrevious() {
    setCustomAnchor((prev) => {
      const base = prev ?? parseDateKey(activeTodayKey);
      return view === "month" ? addMonths(base, -1) : addDays(base, -7);
    });
  }

  function handleNext() {
    setCustomAnchor((prev) => {
      const base = prev ?? parseDateKey(activeTodayKey);
      return view === "month" ? addMonths(base, 1) : addDays(base, 7);
    });
  }

  function handleToday() {
    setCustomAnchor(null);
  }

  function handleTogglePlatform(platform: SocialPlatform) {
    setSelectedPlatforms((prev) => {
      if (prev.length === 0) {
        return [platform];
      }
      if (prev.includes(platform)) {
        return prev.filter((item) => item !== platform);
      }
      const next = [...prev, platform];
      if (next.length === SOCIAL_PLATFORMS.length) {
        return [];
      }
      return next;
    });
  }

  function handleResetPlatforms() {
    setSelectedPlatforms([]);
  }

  function handleToggleExpandDay(dateKey: string) {
    setExpandedDayKeys((prev) => ({
      ...prev,
      [dateKey]: !prev[dateKey],
    }));
  }

  function handleRetryLoad() {
    startRefreshTransition(() => {
      router.refresh();
    });
  }

  function handleJumpToEventDate(dateKey: string) {
    setCustomAnchor(parseDateKey(dateKey));
  }

  const isFilteredEmpty =
    !initialError &&
    totalVisibleEvents === 0 &&
    totalUnfilteredInPeriod > 0 &&
    selectedPlatforms.length > 0;
  const isPeriodEmpty = !initialError && totalVisibleEvents === 0 && !isFilteredEmpty;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
            Schedule Calendar
          </h1>
          <p className="max-w-2xl text-sm leading-[1.6] text-text-secondary">
            Review scheduled and published vertical clips across channels in your
            local timezone.
          </p>
        </div>

        <div
          aria-label={`Local timezone: ${detectedTimeZone ?? "UTC"}`}
          className="inline-flex w-fit items-center gap-2 rounded-[6px] border border-border-subtle bg-surface px-3 py-1.5"
        >
          <Clock
            className="h-3.5 w-3.5 shrink-0 text-text-muted"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="text-xs font-medium text-text-secondary">Timezone</span>
          <span className="font-mono text-xs font-medium text-text-primary">
            {detectedTimeZone ?? "UTC"}
          </span>
        </div>
      </header>

      {initialError ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[10px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-status-failed-icon"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-semibold text-status-failed-fg">
                Unable to load scheduled posts
              </p>
              <p className="text-sm leading-[1.5] text-status-failed-fg/90">
                {initialError}
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            loading={isRefreshing}
            onClick={handleRetryLoad}
            className="shrink-0 self-start sm:self-center"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{isRefreshing ? "Retrying..." : "Retry"}</span>
          </Button>
        </div>
      ) : null}

      <section
        aria-label="Calendar navigation and filters"
        className="flex flex-col gap-3 rounded-[12px] border border-border-subtle bg-surface p-3 sm:p-4"
      >
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="inline-flex items-center gap-1.5">
              <Button
                variant="secondary"
                size="icon"
                onClick={handlePrevious}
                aria-label={view === "month" ? "Previous month" : "Previous week"}
                className="min-h-11 min-w-11 md:min-h-9 md:min-w-9"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleToday}
                className="min-h-11 md:min-h-9 px-3.5"
              >
                Today
              </Button>
              <Button
                variant="secondary"
                size="icon"
                onClick={handleNext}
                aria-label={view === "month" ? "Next month" : "Next week"}
                className="min-h-11 min-w-11 md:min-h-9 md:min-w-9"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>

            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="text-[16px] font-semibold leading-[1.35] text-text-primary">
                {periodHeading}
              </h2>
              <span className="font-mono text-xs text-text-muted tabular-nums">
                {totalVisibleEvents} {totalVisibleEvents === 1 ? "post" : "posts"}
              </span>
            </div>
          </div>

          <div
            role="group"
            aria-label="Calendar view mode"
            className="inline-flex w-full rounded-[8px] border border-border-subtle bg-canvas p-1 sm:w-auto"
          >
            <button
              type="button"
              aria-pressed={view === "month"}
              onClick={() => setView("month")}
              className={[
                "flex-1 sm:flex-none min-h-11 md:min-h-9 rounded-[6px] px-4 text-xs font-medium transition-colors duration-150 ease-out",
                view === "month"
                  ? "bg-elevated text-text-primary font-semibold border border-accent"
                  : "border border-transparent text-text-secondary hover:text-text-primary hover:bg-surface",
              ].join(" ")}
            >
              Month
            </button>
            <button
              type="button"
              aria-pressed={view === "week"}
              onClick={() => setView("week")}
              className={[
                "flex-1 sm:flex-none min-h-11 md:min-h-9 rounded-[6px] px-4 text-xs font-medium transition-colors duration-150 ease-out",
                view === "week"
                  ? "bg-elevated text-text-primary font-semibold border border-accent"
                  : "border border-transparent text-text-secondary hover:text-text-primary hover:bg-surface",
              ].join(" ")}
            >
              Week
            </button>
          </div>
        </div>

        <div
          role="group"
          aria-label="Filter calendar by platform"
          className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3"
        >
          <button
            type="button"
            aria-pressed={selectedPlatforms.length === 0}
            onClick={handleResetPlatforms}
            className={[
              "inline-flex min-h-11 md:min-h-9 items-center gap-1.5 rounded-[6px] border px-3 text-xs font-medium transition-colors duration-150 ease-out",
              selectedPlatforms.length === 0
                ? "border-accent bg-elevated text-text-primary font-semibold"
                : "border-border-control bg-canvas text-text-secondary hover:bg-elevated hover:text-text-primary",
            ].join(" ")}
          >
            <span>All</span>
            <span className="font-mono text-[11px] text-text-muted tabular-nums">
              {totalUnfilteredInPeriod}
            </span>
          </button>

          {SOCIAL_PLATFORMS.map((platform) => {
            const meta = PLATFORM_META[platform];
            const isActive = selectedPlatforms.includes(platform);
            const count = platformCountsInPeriod[platform];

            return (
              <button
                key={platform}
                type="button"
                aria-pressed={isActive}
                aria-label={`Filter ${meta.name}`}
                onClick={() => handleTogglePlatform(platform)}
                className={[
                  "inline-flex min-h-11 md:min-h-9 items-center gap-1.5 rounded-[6px] border px-3 text-xs font-medium transition-colors duration-150 ease-out",
                  isActive
                    ? "border-accent bg-elevated text-text-primary font-semibold"
                    : "border-border-control bg-canvas text-text-secondary hover:bg-elevated hover:text-text-primary",
                ].join(" ")}
              >
                <PlatformMark platform={platform} size={14} />
                <span>{meta.shortLabel}</span>
                <span className="font-mono text-[11px] text-text-muted tabular-nums">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {isFilteredEmpty ? (
        <Card surface="panel" padding="lg" className="flex flex-col items-start gap-3">
          <h2 className="text-[16px] font-semibold leading-[1.35] text-text-primary">
            No posts match the selected platforms in this {view}
          </h2>
          <p className="max-w-xl text-sm leading-[1.6] text-text-secondary">
            There {totalUnfilteredInPeriod === 1 ? "is" : "are"}{" "}
            <span className="font-mono text-text-primary tabular-nums">
              {totalUnfilteredInPeriod}
            </span>{" "}
            {totalUnfilteredInPeriod === 1 ? "post" : "posts"} on other channels
            during {periodHeading}.
          </p>
          <Button variant="secondary" size="md" onClick={handleResetPlatforms}>
            Show all platforms
          </Button>
        </Card>
      ) : null}

      {isPeriodEmpty ? (
        <Card surface="panel" padding="lg" className="flex flex-col items-start gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-border-subtle bg-elevated">
              <CalendarIcon
                className="h-5 w-5 text-text-secondary"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className="flex flex-col gap-1">
              <h2 className="text-[16px] font-semibold leading-[1.35] text-text-primary">
                No scheduled or published posts in {periodHeading}
              </h2>
              <p className="max-w-xl text-sm leading-[1.6] text-text-secondary">
                Assign a publish date to any platform tab from the content editor
                to place clips onto your publishing calendar.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/board"
              className="inline-flex min-h-11 lg:min-h-10 items-center justify-center rounded-[8px] bg-accent px-4 text-sm font-semibold text-accent-ink transition-colors duration-150 ease-out hover:bg-accent-hover active:scale-[0.99]"
            >
              Open Production Board
            </Link>

            {closestEventDateKey ? (
              <Button
                variant="secondary"
                size="md"
                onClick={() => handleJumpToEventDate(closestEventDateKey)}
              >
                Jump to scheduled post ({closestEventDateKey})
              </Button>
            ) : null}
          </div>
        </Card>
      ) : null}

      {/* Desktop Month Grid (>= md) */}
      {!initialError && view === "month" ? (
        <Card
          surface="panel"
          padding="none"
          className="hidden md:block overflow-hidden"
        >
          <div className="grid grid-cols-7 border-b border-border-subtle bg-elevated/60">
            {WEEKDAY_SHORT.map((dayLabel) => (
              <div
                key={dayLabel}
                className="border-r border-border-subtle px-3 py-2.5 text-xs font-medium leading-[1.3] text-text-secondary last:border-r-0"
              >
                {dayLabel}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {monthCells.map((cell, index) => {
              const dayEvents = eventsByDateKey.get(cell.dateKey) ?? [];
              const isExpanded = Boolean(expandedDayKeys[cell.dateKey]);
              const hasOverflow = dayEvents.length > MAX_VISIBLE_MONTH_CHIPS;
              const displayedEvents =
                hasOverflow && !isExpanded
                  ? dayEvents.slice(0, MAX_VISIBLE_MONTH_CHIPS)
                  : dayEvents;
              const hiddenCount = dayEvents.length - MAX_VISIBLE_MONTH_CHIPS;
              const isLastInRow = (index + 1) % 7 === 0;
              const isLastRow = index >= monthCells.length - 7;

              return (
                <div
                  key={cell.dateKey}
                  className={[
                    "flex min-h-[144px] min-w-0 flex-col gap-1.5 p-2",
                    !isLastInRow ? "border-r border-border-subtle" : "",
                    !isLastRow ? "border-b border-border-subtle" : "",
                    cell.isToday
                      ? "bg-surface ring-1 ring-inset ring-accent"
                      : cell.isCurrentMonth
                        ? "bg-surface"
                        : "bg-canvas/60",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={[
                        "inline-flex h-6 min-w-6 items-center justify-center rounded-[6px] px-1.5 font-mono text-xs tabular-nums",
                        cell.isToday
                          ? "bg-accent font-semibold text-accent-ink"
                          : cell.isCurrentMonth
                            ? "font-medium text-text-primary"
                            : "text-text-muted",
                      ].join(" ")}
                    >
                      {cell.parts.day}
                    </span>

                    {cell.isToday ? (
                      <span className="text-[11px] font-medium text-accent">
                        Today
                      </span>
                    ) : dayEvents.length > 0 ? (
                      <span className="font-mono text-[11px] text-text-muted tabular-nums">
                        {dayEvents.length}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex min-w-0 flex-col gap-1.5">
                    {displayedEvents.map((event) => (
                      <CalendarEventChip
                        key={event.id}
                        event={event}
                        variant="compact"
                      />
                    ))}

                    {hasOverflow ? (
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => handleToggleExpandDay(cell.dateKey)}
                        className="min-h-8 w-full rounded-[6px] border border-border-subtle bg-canvas px-2 py-1 text-left font-mono text-[11px] font-medium text-text-secondary transition-colors duration-150 ease-out hover:border-border-hover hover:bg-elevated hover:text-text-primary"
                      >
                        {isExpanded ? "Show fewer" : `+${hiddenCount} more`}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {/* Desktop Week Schedule (>= md) */}
      {!initialError && view === "week" ? (
        <Card
          surface="panel"
          padding="none"
          className="hidden md:grid md:grid-cols-7 overflow-hidden"
        >
          {weekCells.map((cell, index) => {
            const dayEvents = eventsByDateKey.get(cell.dateKey) ?? [];
            const isLastColumn = index === weekCells.length - 1;

            return (
              <div
                key={cell.dateKey}
                className={[
                  "flex min-h-[360px] min-w-0 flex-col bg-surface",
                  !isLastColumn ? "border-r border-border-subtle" : "",
                  cell.isToday ? "ring-1 ring-inset ring-accent" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div
                  className={[
                    "flex items-center justify-between gap-2 border-b border-border-subtle px-3 py-3",
                    cell.isToday ? "bg-elevated" : "bg-elevated/50",
                  ].join(" ")}
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-xs font-medium text-text-secondary">
                      {WEEKDAY_SHORT[cell.weekdayIndex]}
                    </span>
                    <span className="font-mono text-xs font-medium text-text-primary tabular-nums">
                      {MONTH_SHORT_NAMES[cell.parts.month - 1]} {pad2(cell.parts.day)}
                    </span>
                  </div>

                  {cell.isToday ? (
                    <span className="rounded-[6px] bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-ink">
                      Today
                    </span>
                  ) : dayEvents.length > 0 ? (
                    <span className="font-mono text-xs text-text-muted tabular-nums">
                      {dayEvents.length}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-1 min-w-0 flex-col gap-2 p-2.5">
                  {dayEvents.length > 0 ? (
                    dayEvents.map((event) => (
                      <CalendarEventChip
                        key={event.id}
                        event={event}
                        variant="detailed"
                      />
                    ))
                  ) : (
                    <p className="py-4 text-center text-xs text-text-muted">
                      No posts
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      ) : null}

      {/* Mobile Agenda View (< md) */}
      {!initialError && totalVisibleEvents > 0 ? (
        <section
          aria-label="Chronological schedule agenda"
          className="flex flex-col gap-3 md:hidden"
        >
          {mobileAgendaDays.map(({ cell, events }) => (
            <Card
              key={cell.dateKey}
              surface="card"
              padding="none"
              className={cell.isToday ? "border-accent" : ""}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border-subtle bg-elevated/50 px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-semibold text-text-primary">
                    {formatAgendaDayHeading(cell)}
                  </span>
                  {cell.isToday ? (
                    <span className="rounded-[6px] bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-ink">
                      Today
                    </span>
                  ) : null}
                </div>
                <span className="font-mono text-xs text-text-muted tabular-nums">
                  {events.length} {events.length === 1 ? "post" : "posts"}
                </span>
              </div>

              <div className="flex flex-col gap-2 p-3">
                {events.length > 0 ? (
                  events.map((event) => (
                    <CalendarEventChip
                      key={event.id}
                      event={event}
                      variant="detailed"
                    />
                  ))
                ) : (
                  <p className="text-xs text-text-muted">No scheduled posts.</p>
                )}
              </div>
            </Card>
          ))}
        </section>
      ) : null}
    </div>
  );
}
