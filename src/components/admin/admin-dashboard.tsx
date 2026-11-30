"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  Banknote,
  CalendarDays,
  ClipboardList,
  Search,
  UserCheck,
  Users,
  WalletCards,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useAdminStore } from "@/lib/admin/store";
import type { AdminBooking, OpsStatus } from "@/lib/admin/types";
import {
  bookingCollectedAmount,
  bookingDisplayAmount,
} from "@/lib/admin/booking-money";
import { money, OPS_STATUSES, OpsBadge, useRouteLabel } from "@/components/admin/admin-ui";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

type DatePreset = "latest" | "today" | "yesterday" | "5" | "7" | "custom";

type StatTone = "amber" | "rose" | "sky" | "violet" | "emerald" | "gold";

function localYmd(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function dayOffset(offset: number) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return localYmd(date);
}

function recentRange(days: number): { from: string; to: string } {
  const end = new Date();
  end.setHours(12, 0, 0, 0);
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  return { from: localYmd(start), to: localYmd(end) };
}

function bookingMatchesDateRange(
  booking: AdminBooking,
  from: string,
  to: string
) {
  if (!from && !to) return true;
  const start = from || to;
  const end = to || from;
  const days = new Set<string>();
  for (const leg of booking.legs ?? []) {
    if (leg.date) days.add(leg.date);
  }
  if (booking.createdAt) days.add(booking.createdAt.slice(0, 10));
  for (const day of days) {
    if (day >= start && day <= end) return true;
  }
  return false;
}

const toneClass: Record<
  StatTone,
  { card: string; icon: string; value: string }
> = {
  amber: {
    card: "border-amber-200/80 bg-gradient-to-br from-amber-50 to-white",
    icon: "bg-amber-100 text-amber-800 ring-amber-200",
    value: "text-amber-950",
  },
  rose: {
    card: "border-rose-200/80 bg-gradient-to-br from-rose-50 to-white",
    icon: "bg-rose-100 text-rose-800 ring-rose-200",
    value: "text-rose-950",
  },
  sky: {
    card: "border-sky-200/80 bg-gradient-to-br from-sky-50 to-white",
    icon: "bg-sky-100 text-sky-800 ring-sky-200",
    value: "text-sky-950",
  },
  violet: {
    card: "border-violet-200/80 bg-gradient-to-br from-violet-50 to-white",
    icon: "bg-violet-100 text-violet-800 ring-violet-200",
    value: "text-violet-950",
  },
  emerald: {
    card: "border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-white",
    icon: "bg-emerald-100 text-emerald-800 ring-emerald-200",
    value: "text-emerald-950",
  },
  gold: {
    card: "border-yellow-200/80 bg-gradient-to-br from-yellow-50 to-white",
    icon: "bg-yellow-100 text-yellow-900 ring-yellow-200",
    value: "text-yellow-950",
  },
};

export function AdminDashboard() {
  const t = useTranslations("Admin");
  const bookings = useAdminStore((s) => s.bookings);
  const drivers = useAdminStore((s) => s.drivers);
  const routeLabel = useRouteLabel();

  const [query, setQuery] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("latest");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState<OpsStatus | "all">("all");

  const activeDateRange = useMemo(() => {
    if (datePreset === "today") {
      const day = dayOffset(0);
      return { from: day, to: day };
    }
    if (datePreset === "yesterday") {
      const day = dayOffset(-1);
      return { from: day, to: day };
    }
    if (datePreset === "5") return recentRange(5);
    if (datePreset === "7") return recentRange(7);
    if (datePreset === "custom") return { from: dateFrom, to: dateTo };
    return { from: "", to: "" };
  }, [datePreset, dateFrom, dateTo]);

  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset === "today") {
      const day = dayOffset(0);
      setDateFrom(day);
      setDateTo(day);
      return;
    }
    if (preset === "yesterday") {
      const day = dayOffset(-1);
      setDateFrom(day);
      setDateTo(day);
      return;
    }
    if (preset === "5" || preset === "7") {
      const range = recentRange(Number(preset));
      setDateFrom(range.from);
      setDateTo(range.to);
      return;
    }
    if (preset === "latest") {
      setDateFrom("");
      setDateTo("");
      return;
    }
    if (preset === "custom" && !dateFrom && !dateTo) {
      const today = localYmd();
      setDateFrom(today);
      setDateTo(today);
    }
  };

  const datePresetLabel =
    datePreset === "latest"
      ? t("filterDateLatest")
      : datePreset === "today"
        ? t("filterDateToday")
        : datePreset === "yesterday"
          ? t("filterDateYesterday")
          : datePreset === "custom"
            ? t("filterDateCustom")
            : t("filterDateDays", { n: Number(datePreset) });

  const stats = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const open = bookings.filter(
      (b) => !["completed", "cancelled"].includes(b.opsStatus)
    );
    const payReview = bookings.filter((b) => b.opsStatus === "payment_review");
    const todayJobs = bookings.filter((b) =>
      b.legs.some((l) => l.date === today)
    );
    const assigned = bookings.filter((b) =>
      ["assigned", "in_progress"].includes(b.opsStatus)
    );
    const revenue = bookings
      .filter((b) => b.payment?.status === "paid" && b.status !== "cancelled")
      .reduce((sum, b) => sum + bookingCollectedAmount(b), 0);
    return {
      open: open.length,
      payReview: payReview.length,
      todayJobs: todayJobs.length,
      assigned: assigned.length,
      revenue,
      activeDrivers: drivers.filter((d) => d.active).length,
    };
  }, [bookings, drivers]);

  const filteredRecent = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...bookings]
      .sort((a, b) => {
        const ta = Date.parse(a.createdAt || a.updatedAt || "") || 0;
        const tb = Date.parse(b.createdAt || b.updatedAt || "") || 0;
        return tb - ta;
      })
      .filter((b) => {
        if (statusFilter !== "all" && b.opsStatus !== statusFilter) return false;
        if (
          !bookingMatchesDateRange(
            b,
            activeDateRange.from,
            activeDateRange.to
          )
        ) {
          return false;
        }
        if (!q) return true;
        return (
          b.bookingNumber.toLowerCase().includes(q) ||
          b.customerName.toLowerCase().includes(q) ||
          b.customerPhone.replace(/\s/g, "").includes(q.replace(/\s/g, "")) ||
          (b.customerEmail ?? "").toLowerCase().includes(q)
        );
      })
      .slice(0, 10);
  }, [
    bookings,
    query,
    statusFilter,
    activeDateRange.from,
    activeDateRange.to,
  ]);

  const statItems: {
    key: string;
    label: string;
    value: string;
    tone: StatTone;
    icon: typeof ClipboardList;
    href: string;
  }[] = [
    {
      key: "open",
      label: t("statOpen"),
      value: String(stats.open),
      tone: "amber",
      icon: ClipboardList,
      href: "/admin/bookings",
    },
    {
      key: "pay",
      label: t("statPayReview"),
      value: String(stats.payReview),
      tone: "rose",
      icon: WalletCards,
      href: "/admin/payments",
    },
    {
      key: "today",
      label: t("statToday"),
      value: String(stats.todayJobs),
      tone: "sky",
      icon: CalendarDays,
      href: "/admin/schedule",
    },
    {
      key: "assigned",
      label: t("statAssigned"),
      value: String(stats.assigned),
      tone: "violet",
      icon: UserCheck,
      href: "/admin/bookings",
    },
    {
      key: "drivers",
      label: t("statDrivers"),
      value: String(stats.activeDrivers),
      tone: "emerald",
      icon: Users,
      href: "/admin/drivers",
    },
    {
      key: "revenue",
      label: t("statRevenue"),
      value: money(stats.revenue),
      tone: "gold",
      icon: Banknote,
      href: "/admin/payments",
    },
  ];

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-xl space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 sm:text-[28px]">
            {t("dashboardTitle")}
          </h1>
          <p className="text-sm leading-relaxed text-zinc-500">
            {t("dashboardSubtitle")}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
        {statItems.map((item) => {
          const tone = toneClass[item.tone];
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href}
              className={cn(
                "group rounded-2xl border px-4 py-4 transition hover:-translate-y-0.5 hover:shadow-md sm:px-5 sm:py-5",
                tone.card
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-wide text-zinc-600 sm:text-xs">
                  {item.label}
                </p>
                <span
                  className={cn(
                    "inline-flex size-8 shrink-0 items-center justify-center rounded-xl ring-1 sm:size-9",
                    tone.icon
                  )}
                >
                  <Icon className="size-4" />
                </span>
              </div>
              <p
                className={cn(
                  "mt-3 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl",
                  tone.value
                )}
              >
                {item.value}
              </p>
            </Link>
          );
        })}
      </div>

      <section className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
        <div className="flex flex-col gap-3 border-b border-zinc-100 px-5 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-zinc-950">
                {t("recentBookings")}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                {t("recentBookingsHint")}
              </p>
            </div>
            <Link
              href="/admin/bookings"
              className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-amber-800 transition hover:text-amber-950"
            >
              {t("viewAllBookings")} <ArrowRight className="size-3.5" />
            </Link>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("searchBookings")}
                className="h-11 min-h-11 rounded-xl border-zinc-200 bg-zinc-50/80 pl-9 shadow-none"
              />
            </div>
            <Select
              value={datePreset}
              onValueChange={(v) => v && applyDatePreset(v as DatePreset)}
            >
              <SelectTrigger className="h-11 min-h-11 w-full rounded-xl border-zinc-200 bg-zinc-50/80 text-sm shadow-none data-[size=default]:h-11">
                <SelectValue placeholder={t("filterDateRange")}>
                  {datePresetLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="latest">{t("filterDateLatest")}</SelectItem>
                <SelectItem value="today">{t("filterDateToday")}</SelectItem>
                <SelectItem value="yesterday">{t("filterDateYesterday")}</SelectItem>
                <SelectItem value="5">{t("filterDateDays", { n: 5 })}</SelectItem>
                <SelectItem value="7">{t("filterDateDays", { n: 7 })}</SelectItem>
                <SelectItem value="custom">{t("filterDateCustom")}</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={statusFilter}
              onValueChange={(v) =>
                v && setStatusFilter(v as OpsStatus | "all")
              }
            >
              <SelectTrigger
                className="h-11 min-h-11 w-full rounded-xl border-zinc-200 bg-zinc-50/80 text-sm shadow-none data-[size=default]:h-11"
                aria-label={t("filterStatus")}
              >
                <SelectValue>
                  {statusFilter === "all"
                    ? t("filterAll")
                    : t(`ops.${statusFilter}`)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("filterAll")}</SelectItem>
                {OPS_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {t(`ops.${status}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {datePreset === "custom" ? (
              <>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="h-11 min-h-11 rounded-xl border-zinc-200 bg-zinc-50/80 shadow-none"
                  aria-label={t("filterDateFrom")}
                />
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="h-11 min-h-11 rounded-xl border-zinc-200 bg-zinc-50/80 shadow-none"
                  aria-label={t("filterDateTo")}
                />
              </>
            ) : null}
          </div>
        </div>

        {filteredRecent.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-zinc-500 sm:px-6">
            {t("recentEmpty")}
          </p>
        ) : (
          <ul className="space-y-2.5 px-3 pb-4 pt-1 sm:space-y-0 sm:divide-y sm:divide-zinc-100 sm:px-0 sm:pb-0 sm:pt-0">
            {filteredRecent.map((b) => {
              const leg = b.legs[0];
              const when = leg
                ? `${leg.date}${leg.time ? ` · ${leg.time}` : ""}`
                : b.createdAt?.slice(0, 16).replace("T", " ") || "—";
              const href = `/admin/bookings/?confirm=${encodeURIComponent(b.bookingNumber)}`;
              return (
                <li key={b.id}>
                  <Link
                    href={href}
                    className={cn(
                      "block rounded-2xl border border-zinc-200/90 bg-zinc-50/60 p-3.5 transition hover:border-zinc-300 hover:bg-white",
                      "sm:rounded-none sm:border-0 sm:bg-transparent sm:px-6 sm:py-5 sm:hover:bg-zinc-50/80"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[13px] font-semibold tracking-tight text-zinc-950">
                          #{b.bookingNumber}
                        </p>
                        <p className="text-sm font-medium text-zinc-800">
                          {b.customerName || "—"}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <OpsBadge
                          status={b.opsStatus}
                          label={t(`ops.${b.opsStatus}`)}
                        />
                        <p className="text-sm font-semibold tabular-nums text-zinc-950">
                          {money(bookingDisplayAmount(b))}
                        </p>
                      </div>
                    </div>
                    <p className="mt-2.5 text-[13px] leading-snug text-zinc-600">
                      {routeLabel(b)}
                    </p>
                    <p className="mt-1.5 text-xs tabular-nums text-zinc-500">
                      {t("pickupAt")}{" "}
                      <span className="font-medium text-zinc-700">{when}</span>
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
