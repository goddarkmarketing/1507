"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, ChevronUp, Expand, Pencil, Printer, RotateCcw, Trash2 } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { useAdminStore } from "@/lib/admin/store";
import { dropoffDetailLabel } from "@/lib/data/nearby-hotels";
import { getLocation } from "@/lib/data/locations";
import { locationShortName } from "@/lib/i18n-labels";
import { OpsBadge } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BookingType, VehicleCode } from "@/lib/types";

function shiftDate(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function tripCode(type: BookingType | undefined | null) {
  if (type === "round-trip") return "RT";
  if (type === "one-way") return "OW";
  if (!type) return "—";
  return type.slice(0, 2).toUpperCase();
}

function vehicleShort(code: VehicleCode) {
  const map: Partial<Record<VehicleCode, string>> = {
    ECO: "Eco",
    PREM: "Lux",
    SUV: "SUV",
    VAN: "Van",
    EXE: "VIP",
    VIP: "Alp",
    SIG: "Sig",
    BUS: "Bus",
  };
  return map[code] ?? code;
}

function isScheduleDemoBooking(id: string, bookingNumber: string) {
  return (
    id.startsWith("sched-demo-") || bookingNumber.startsWith("KLT-DEMO-")
  );
}

export function AdminSchedulePage() {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const router = useRouter();
  const bookings = useAdminStore((s) => s.bookings);
  const drivers = useAdminStore((s) => s.drivers);
  const today = () => new Date().toISOString().slice(0, 10);
  const [day, setDay] = useState(today);
  const [dayPreset, setDayPreset] = useState<
    "yesterday" | "today" | "tomorrow" | "custom"
  >("today");
  const isFiltered = day !== today() || dayPreset === "custom";
  const applyDayPreset = (
    preset: "yesterday" | "today" | "tomorrow" | "custom"
  ) => {
    const t0 = today();
    setDayPreset(preset);
    if (preset === "today") setDay(t0);
    else if (preset === "yesterday") setDay(shiftDate(t0, -1));
    else if (preset === "tomorrow") setDay(shiftDate(t0, 1));
  };
  const setDayFromControl = (next: string) => {
    setDay(next);
    const t0 = today();
    if (next === t0) setDayPreset("today");
    else if (next === shiftDate(t0, -1)) setDayPreset("yesterday");
    else if (next === shiftDate(t0, 1)) setDayPreset("tomorrow");
    else setDayPreset("custom");
  };

  const tableOuterRef = useRef<HTMLDivElement>(null);
  const tableInnerRef = useRef<HTMLDivElement>(null);
  const [tableScale, setTableScale] = useState(1);
  const [tableScaledHeight, setTableScaledHeight] = useState<
    number | undefined
  >();
  const [focusRowIndex, setFocusRowIndex] = useState(0);

  useEffect(() => {
    const current = useAdminStore.getState().bookings;
    const cleaned = current.filter(
      (b) => !isScheduleDemoBooking(b.id, b.bookingNumber)
    );
    if (cleaned.length !== current.length) {
      useAdminStore.setState({ bookings: cleaned });
    }
  }, []);

  const short = (id: string) =>
    locationShortName(getLocation(id), locale) || id;

  const jobs = useMemo(() => {
    return bookings
      .filter((b) => !isScheduleDemoBooking(b.id, b.bookingNumber))
      .flatMap((b) =>
        (b.legs ?? [])
          .filter((l) => l.date === day)
          .map((leg) => ({ booking: b, leg }))
      )
      .sort((a, b) => a.leg.time.localeCompare(b.leg.time));
  }, [bookings, day]);

  useEffect(() => {
    setFocusRowIndex((i) =>
      jobs.length === 0 ? 0 : Math.min(i, jobs.length - 1)
    );
  }, [jobs]);

  const focusedJob = jobs[focusRowIndex] ?? null;

  const moveFocusRow = (delta: number) => {
    if (jobs.length === 0) return;
    setFocusRowIndex((i) => {
      const next = Math.max(0, Math.min(jobs.length - 1, i + delta));
      const rowKey = `${jobs[next]?.booking.id}-${jobs[next]?.leg.id}`;
      window.requestAnimationFrame(() => {
        const el = tableInnerRef.current?.querySelector(
          `[data-schedule-row="${rowKey}"]`
        );
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
      return next;
    });
  };

  const openFocusedDetail = () => {
    if (!focusedJob) return;
    router.push(
      `/admin/bookings/?confirm=${encodeURIComponent(focusedJob.booking.bookingNumber)}`
    );
  };

  useEffect(() => {
    const outer = tableOuterRef.current;
    const inner = tableInnerRef.current;
    if (!outer || !inner) return;

    const fit = () => {
      const narrow = window.matchMedia("(max-width: 1023px)").matches;
      if (!narrow) {
        setTableScale(1);
        setTableScaledHeight(undefined);
        return;
      }
      const need = Math.max(inner.scrollWidth, 1);
      const avail = Math.max(outer.clientWidth, 1);
      const next = Math.min(1, avail / need);
      setTableScale(next);
      setTableScaledHeight(Math.ceil(inner.scrollHeight * next));
    };

    const raf = window.requestAnimationFrame(fit);
    const ro = new ResizeObserver(() => {
      window.requestAnimationFrame(fit);
    });
    ro.observe(outer);
    ro.observe(inner);
    window.addEventListener("resize", fit);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [jobs]);

  const driverName = (id?: string | null) => {
    if (!id) return "—";
    const d = drivers.find((x) => x.id === id);
    return d ? d.name.split(" ")[0] : "—";
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-zinc-950 sm:text-2xl">
            {t("scheduleTitle")}
          </h1>
          <p className="hidden text-xs leading-relaxed text-zinc-500 sm:block sm:text-sm">
            {t("scheduleSubtitle")}
          </p>
        </div>
        {/* Desktop day controls — same h-10 / rounded-md as bookings */}
        <div className="hidden flex-wrap items-center gap-2 lg:flex">
          <Button
            variant="outline"
            size="sm"
            className="h-10 min-h-10 rounded-md border-zinc-200 bg-white px-3 text-xs"
            onClick={() => setDayFromControl(shiftDate(day, -1))}
          >
            {t("prevDay")}
          </Button>
          <input
            type="date"
            value={day}
            onChange={(e) => setDayFromControl(e.target.value)}
            className="h-10 min-h-10 rounded-md border border-zinc-200 bg-white px-3 text-xs leading-none"
          />
          <Button
            variant="outline"
            size="sm"
            className="h-10 min-h-10 rounded-md border-zinc-200 bg-white px-3 text-xs"
            onClick={() => setDayFromControl(shiftDate(day, 1))}
          >
            {t("nextDay")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 min-h-10 rounded-md border-zinc-200 bg-white px-3 text-xs"
            disabled={!isFiltered}
            onClick={() => applyDayPreset("today")}
          >
            <RotateCcw className="size-3.5" />
            {t("clearFilters")}
          </Button>
          <span className="text-xs font-semibold text-zinc-700">
            {t("scheduleJobCount", { n: jobs.length })}
          </span>
        </div>
      </div>

      {/* Mobile: tap presets like bookings — equal h-10, rounded-md, no dropdown */}
      <div className="space-y-3 lg:hidden">
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
          {(
            [
              ["yesterday", t("filterDateYesterday")],
              ["today", t("filterDateToday")],
              ["tomorrow", t("nextDay")],
              ["custom", t("filterDateCustom")],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => applyDayPreset(id)}
              className={cn(
                "inline-flex h-10 min-h-10 items-center justify-center rounded-md px-1.5 text-[11px] font-medium leading-tight whitespace-nowrap",
                dayPreset === id
                  ? "bg-emerald-500 text-white"
                  : "border border-zinc-200 bg-white text-zinc-700"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {dayPreset === "custom" ? (
          <input
            type="date"
            value={day}
            onChange={(e) => setDayFromControl(e.target.value)}
            aria-label={t("filterDate")}
            className="h-10 min-h-10 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs leading-none shadow-sm"
          />
        ) : null}
        <div className="flex h-10 items-stretch gap-1">
          <button
            type="button"
            disabled={!isFiltered}
            onClick={() => applyDayPreset("today")}
            className="inline-flex h-10 min-h-10 flex-1 items-center justify-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 disabled:opacity-40"
          >
            <RotateCcw className="size-3.5" />
            {t("clearFilters")}
          </button>
          <span className="inline-flex h-10 min-h-10 min-w-[4.5rem] items-center justify-center rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-semibold text-zinc-700">
            {t("scheduleJobCount", { n: jobs.length })}
          </span>
        </div>
      </div>

      <div
        ref={tableOuterRef}
        className="w-full overflow-hidden rounded-none border border-zinc-300 bg-white sm:rounded-lg sm:overflow-x-auto sm:shadow-sm lg:overflow-x-auto"
        style={
          tableScale < 1 && tableScaledHeight
            ? { height: tableScaledHeight }
            : undefined
        }
      >
        {jobs.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-zinc-500">
            {t("emptySchedule")}
          </p>
        ) : (
          <div
            ref={tableInnerRef}
            className="w-max min-w-full"
            style={
              tableScale < 1
                ? {
                    transform: `scale(${tableScale})`,
                    transformOrigin: "top left",
                  }
                : undefined
            }
          >
            <table className="w-max min-w-full border-collapse text-left text-[11px] leading-snug sm:text-xs">
              <thead>
                <tr className="bg-zinc-100 text-[10px] font-semibold whitespace-nowrap text-zinc-600 sm:text-[11px]">
                  <th className="border-b border-zinc-300 px-2 py-2">
                    {t("scheduleColOrder")}
                  </th>
                  <th className="border-b border-zinc-300 px-2 py-2">
                    {t("scheduleColFrom")}
                  </th>
                  <th className="border-b border-zinc-300 px-2 py-2">
                    {t("scheduleColTo")}
                  </th>
                  <th className="border-b border-zinc-300 px-2 py-2 whitespace-nowrap">
                    {t("scheduleColPickup")}
                  </th>
                  <th className="border-b border-zinc-300 px-2 py-2">
                    {t("scheduleColFlight")}
                  </th>
                  <th className="border-b border-zinc-300 px-2 py-2">
                    {t("scheduleColCar")}
                  </th>
                  <th className="border-b border-zinc-300 px-2 py-2">
                    {t("scheduleColTrip")}
                  </th>
                  <th className="border-b border-zinc-300 px-2 py-2">
                    {t("scheduleColDriver")}
                  </th>
                  <th className="border-b border-zinc-300 px-2 py-2">
                    {t("scheduleColStatus")}
                  </th>
                  <th className="border-b border-zinc-300 px-2 py-2 text-center">
                    ·
                  </th>
                </tr>
              </thead>
              <tbody>
                {jobs.map(({ booking, leg }, index) => {
                  const toIsAirport =
                    getLocation(leg.toId)?.type === "airport";
                  const when = `${leg.date.slice(8, 10)}/${leg.date.slice(5, 7)} ${leg.time}`;
                  const rowKey = `${booking.id}-${leg.id}`;
                  const focused = index === focusRowIndex;
                  return (
                    <tr
                      key={rowKey}
                      data-schedule-row={rowKey}
                      onClick={() => setFocusRowIndex(index)}
                      className={cn(
                        "border-b border-zinc-200",
                        focused
                          ? "bg-amber-50 ring-1 ring-inset ring-amber-300"
                          : index % 2 === 0
                            ? "bg-white"
                            : "bg-zinc-50/80"
                      )}
                    >
                      <td
                        className={cn(
                          "px-2 py-2 font-semibold whitespace-nowrap",
                          booking.type === "round-trip"
                            ? "text-rose-600"
                            : "text-zinc-900"
                        )}
                      >
                        <Link
                          href={`/admin/bookings/?confirm=${encodeURIComponent(booking.bookingNumber)}`}
                          className="underline-offset-2 hover:underline"
                        >
                          {booking.bookingNumber}
                        </Link>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-zinc-800">
                        {short(leg.fromId)}
                      </td>
                      <td
                        className={cn(
                          "px-2 py-2 font-medium whitespace-nowrap",
                          toIsAirport ? "text-rose-600" : "text-zinc-800"
                        )}
                      >
                        {dropoffDetailLabel(leg.toId, leg.hotelName, locale) ||
                          short(leg.toId)}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-zinc-800 tabular-nums">
                        {when}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-zinc-700">
                        {booking.flightNumber || "—"}
                      </td>
                      <td className="px-2 py-2 font-medium whitespace-nowrap text-zinc-800">
                        {vehicleShort(leg.vehicleCode)}
                        {booking.passengerCount
                          ? ` · ${t("paxShort", { n: booking.passengerCount })}`
                          : ""}
                      </td>
                      <td className="px-2 py-2 font-semibold whitespace-nowrap text-zinc-800">
                        {tripCode(booking.type)}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-zinc-700">
                        {driverName(booking.driverId)}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        <OpsBadge
                          status={booking.opsStatus}
                          label={t(`ops.${booking.opsStatus}`)}
                          compact
                        />
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <Link
                            href={`/booking/voucher/?n=${encodeURIComponent(booking.bookingNumber)}`}
                            target="_blank"
                            className="inline-flex size-6 items-center justify-center rounded bg-emerald-600 text-white"
                            title={t("scheduleActionPrint")}
                          >
                            <Printer className="size-3.5" />
                          </Link>
                          <Link
                            href={`/admin/bookings/?confirm=${encodeURIComponent(booking.bookingNumber)}&edit=1`}
                            className="inline-flex size-6 items-center justify-center rounded bg-amber-500 text-white"
                            title={t("scheduleActionEdit")}
                          >
                            <Pencil className="size-3.5" />
                          </Link>
                          <button
                            type="button"
                            className="inline-flex size-6 items-center justify-center rounded bg-rose-600 text-white"
                            title={t("scheduleActionCancel")}
                            onClick={() =>
                              useAdminStore
                                .getState()
                                .setOpsStatus(booking.id, "cancelled")
                            }
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="hidden text-[11px] text-zinc-400 lg:block">
        {t("scheduleHint")}
      </p>

      {jobs.length > 0 ? (
        <>
          <div className="h-14 lg:hidden" aria-hidden />
          <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-zinc-200 bg-white px-2 py-1.5 lg:hidden">
            <div className="mx-auto flex max-w-lg items-center gap-1">
              <button
                type="button"
                aria-label={t("mobileRowPrev")}
                disabled={focusRowIndex <= 0}
                onClick={() => moveFocusRow(-1)}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-800 disabled:opacity-35"
              >
                <ChevronUp className="size-5" />
              </button>
              <button
                type="button"
                aria-label={t("mobileRowNext")}
                disabled={focusRowIndex >= jobs.length - 1}
                onClick={() => moveFocusRow(1)}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-800 disabled:opacity-35"
              >
                <ChevronDown className="size-5" />
              </button>
              <div className="min-w-0 flex-1 px-1">
                <p className="truncate font-mono text-[11px] font-semibold text-zinc-900">
                  {focusedJob?.booking.bookingNumber ?? "—"}
                </p>
                <p className="truncate text-[10px] text-zinc-500">
                  {focusRowIndex + 1}/{jobs.length} · {t("mobileRowHint")}
                </p>
              </div>
              <button
                type="button"
                aria-label={t("mobileRowExpand")}
                disabled={!focusedJob}
                onClick={openFocusedDetail}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-emerald-500 px-3 text-[11px] font-semibold text-white disabled:opacity-35"
              >
                <Expand className="size-3.5" />
                {t("manageDetail")}
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
