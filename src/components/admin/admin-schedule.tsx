"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Pencil, Printer, RotateCcw, Trash2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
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
  const bookings = useAdminStore((s) => s.bookings);
  const drivers = useAdminStore((s) => s.drivers);
  const today = () => new Date().toISOString().slice(0, 10);
  const [day, setDay] = useState(today);
  const isFiltered = day !== today();

  const tableOuterRef = useRef<HTMLDivElement>(null);
  const tableInnerRef = useRef<HTMLDivElement>(null);
  const [tableScale, setTableScale] = useState(1);
  const [tableScaledHeight, setTableScaledHeight] = useState<
    number | undefined
  >();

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
          <p className="text-xs leading-relaxed text-zinc-500 sm:text-sm">
            {t("scheduleSubtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 rounded-md border-zinc-200 bg-white px-2.5 text-xs"
            onClick={() => setDay((d) => shiftDate(d, -1))}
          >
            {t("prevDay")}
          </Button>
          <input
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-xs"
          />
          <Button
            variant="outline"
            size="sm"
            className="h-8 rounded-md border-zinc-200 bg-white px-2.5 text-xs"
            onClick={() => setDay((d) => shiftDate(d, 1))}
          >
            {t("nextDay")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 rounded-md border-zinc-200 bg-white px-2.5 text-xs"
            disabled={!isFiltered}
            onClick={() => setDay(today())}
          >
            <RotateCcw className="size-3.5" />
            {t("clearFilters")}
          </Button>
          <span className="text-xs font-semibold text-zinc-700">
            {t("scheduleJobCount", { n: jobs.length })}
          </span>
        </div>
      </div>

      <div
        ref={tableOuterRef}
        className="w-full overflow-hidden rounded-lg border border-zinc-300 bg-white sm:overflow-x-auto sm:shadow-sm lg:overflow-x-auto"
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
                  return (
                    <tr
                      key={`${booking.id}-${leg.id}`}
                      className={cn(
                        "border-b border-zinc-200",
                        index % 2 === 0 ? "bg-white" : "bg-zinc-50/80"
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
      <p className="text-[11px] text-zinc-400">{t("scheduleHint")}</p>
    </div>
  );
}
