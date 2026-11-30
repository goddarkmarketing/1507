"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  Car,
  ClipboardList,
  CreditCard,
  ExternalLink,
  Images,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Table2,
  Users,
  Truck,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { useAdminStore, selectUnseenBookingsCount } from "@/lib/admin/store";
import { useSettingsStore } from "@/lib/admin/settings-store";
import { useBookingStore } from "@/lib/booking/store";
import { reclaimLocalBookingStorage } from "@/lib/booking/slim-storage";
import { canSeeAdminNav } from "@/lib/admin/access";
import type { StaffRole } from "@/lib/admin/settings";
import { siteConfig } from "@/lib/site-config";
import { cn } from "@/lib/utils";

const NAV_MAIN = [
  { href: "/admin/dashboard", key: "dashboard", icon: LayoutDashboard },
  { href: "/admin/bookings", key: "bookings", icon: ClipboardList },
  { href: "/admin/payments", key: "payments", icon: CreditCard },
  { href: "/admin/schedule", key: "schedule", icon: CalendarDays },
  { href: "/admin/prices", key: "prices", icon: Table2 },
  { href: "/admin/rental-cars", key: "rentalCars", icon: Images },
  { href: "/admin/vehicles", key: "vehicles", icon: Truck },
] as const;

/** Frequent ops — fixed bottom tabs on mobile */
const NAV_BOTTOM = [
  { href: "/admin/dashboard", key: "dashboard", icon: LayoutDashboard },
  { href: "/admin/bookings", key: "bookings", icon: ClipboardList },
  { href: "/admin/payments", key: "payments", icon: CreditCard },
  { href: "/admin/schedule", key: "schedule", icon: CalendarDays },
] as const;

const NAV_TEAM = [
  { href: "/admin/drivers", key: "drivers", icon: Car },
  { href: "/admin/customers", key: "customers", icon: Users },
] as const;

const NAV_SYSTEM = [
  { href: "/admin/settings", key: "settings", icon: Settings },
] as const;

function canSee(role: StaffRole | null, href: string) {
  return canSeeAdminNav(role, href);
}

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  badge,
  onClick,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  badge?: number;
  onClick?: () => void;
}) {
  const showBadge = typeof badge === "number" && badge > 0;
  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors",
        active
          ? "bg-zinc-900 text-white shadow-sm"
          : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950"
      )}
    >
      <Icon
        className={cn(
          "size-4 shrink-0",
          active ? "text-amber-300" : "text-zinc-400"
        )}
      />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {showBadge ? (
        <span
          className={cn(
            "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-semibold text-white tabular-nums",
            active && "ring-1 ring-white/20"
          )}
          aria-label={`${badge}`}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
    </Link>
  );
}

export function AdminGuard({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Admin");
  const router = useRouter();
  const pathname = usePathname();
  const authenticated = useAdminStore((s) => s.authenticated);
  const staffRole = useAdminStore((s) => s.staffRole);
  const staffName = useAdminStore((s) => s.staffName);
  const login = useAdminStore((s) => s.login);
  const logout = useAdminStore((s) => s.logout);
  const syncCustomerBookings = useAdminStore((s) => s.syncCustomerBookings);
  const markBookingsMenuSeen = useAdminStore((s) => s.markBookingsMenuSeen);
  const bookings = useAdminStore((s) => s.bookings);
  const unseenBookings = useAdminStore(selectUnseenBookingsCount);
  const confirmedBookings = useBookingStore((s) => s.confirmedBookings);
  const [ready, setReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const finish = () => {
      if (!alive) return;
      if (
        !useAdminStore.persist.hasHydrated() ||
        !useSettingsStore.persist.hasHydrated()
      ) {
        return;
      }
      setReady(true);
    };
    finish();
    const unsubAdmin = useAdminStore.persist.onFinishHydration(finish);
    const unsubSettings = useSettingsStore.persist.onFinishHydration(finish);
    return () => {
      alive = false;
      unsubAdmin?.();
      unsubSettings?.();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!reclaimLocalBookingStorage()) return;
    useAdminStore.setState({ bookings: [], drivers: [] });
    useBookingStore.setState({ confirmedBookings: [] });
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    // Read live store so a same-tick production wipe is not re-merged.
    syncCustomerBookings(useBookingStore.getState().confirmedBookings);
  }, [ready, confirmedBookings, syncCustomerBookings]);

  useEffect(() => {
    if (!ready || !authenticated) return;
    const pull = () => {
      void useAdminStore.getState().pullRemoteBookings();
    };
    void (async () => {
      await useAdminStore.getState().pullRemoteBookings();
      useAdminStore.getState().ensureBookingsMenuSeeded();
    })();
    const timer = window.setInterval(pull, 15_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") pull();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", pull);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", pull);
    };
  }, [ready, authenticated]);

  useEffect(() => {
    if (!ready || !authenticated) return;
    if (pathname === "/admin" || pathname === "/admin/") {
      router.replace("/admin/dashboard");
    }
  }, [ready, authenticated, pathname, router]);

  useEffect(() => {
    if (!ready || !authenticated) return;
    if (!(pathname === "/admin/bookings" || pathname.startsWith("/admin/bookings/"))) {
      return;
    }
    markBookingsMenuSeen();
  }, [ready, authenticated, pathname, bookings, markBookingsMenuSeen]);

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const pageTitle = (() => {
    const all = [...NAV_MAIN, ...NAV_TEAM, ...NAV_SYSTEM];
    const hit = all.find((item) => isActive(item.href));
    return hit ? t(`nav.${hit.key}`) : t("panelTitle");
  })();

  if (!ready) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-white text-sm text-muted-foreground">
        {t("loading")}
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-white px-4">
        <form
          className="w-full max-w-[380px] space-y-5 rounded-2xl border border-zinc-200/80 bg-white p-8 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            const ok = login(username, password);
            if (!ok) setError(t("loginError"));
            else setError("");
          }}
        >
          <div className="space-y-2">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-amber-700 uppercase">
              {siteConfig.shortName}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              {t("loginTitle")}
            </h1>
            <p className="text-sm leading-relaxed text-zinc-500">
              {t("loginHint")}
            </p>
          </div>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-600">
                {t("username")}
              </label>
              <input
                className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3.5 text-sm outline-none transition focus:border-zinc-300 focus:bg-white focus:ring-2 focus:ring-amber-200/80"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-600">
                {t("password")}
              </label>
              <input
                type="password"
                className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3.5 text-sm outline-none transition focus:border-zinc-300 focus:bg-white focus:ring-2 focus:ring-amber-200/80"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" className="h-11 w-full rounded-xl">
            {t("signIn")}
          </Button>
          <Link
            href="/"
            className="block text-center text-sm text-zinc-500 transition hover:text-zinc-900"
          >
            {t("backToSite")}
          </Link>
        </form>
      </div>
    );
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 px-5 pt-6 pb-5">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold tracking-[0.16em] text-amber-700 uppercase">
            {siteConfig.shortName}
          </p>
          <p className="mt-1 truncate text-base font-semibold tracking-tight text-zinc-950">
            {t("panelTitle")}
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            {staffName
              ? `${staffName} · ${t(`settingsRole.${staffRole ?? "admin"}`)}`
              : t("opsLabel")}
          </p>
        </div>
        <button
          type="button"
          className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 lg:hidden"
          onClick={() => setMenuOpen(false)}
          aria-label="Close"
        >
          <X className="size-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        <p className="px-3 pb-2 text-[10px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
          {t("navGroupOps")}
        </p>
        <nav className="space-y-0.5">
          {NAV_MAIN.filter((item) => canSee(staffRole, item.href)).map(
            (item) => (
              <NavLink
                key={item.href}
                href={item.href}
                label={t(`nav.${item.key}`)}
                icon={item.icon}
                active={isActive(item.href)}
                badge={
                  item.href === "/admin/bookings" ? unseenBookings : undefined
                }
                onClick={() => {
                  if (item.href === "/admin/bookings") {
                    markBookingsMenuSeen();
                  }
                  setMenuOpen(false);
                }}
              />
            )
          )}
        </nav>

        <p className="mt-6 px-3 pb-2 text-[10px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
          {t("navGroupTeam")}
        </p>
        <nav className="space-y-0.5">
          {NAV_TEAM.filter((item) => canSee(staffRole, item.href)).map(
            (item) => (
              <NavLink
                key={item.href}
                href={item.href}
                label={t(`nav.${item.key}`)}
                icon={item.icon}
                active={isActive(item.href)}
                onClick={() => setMenuOpen(false)}
              />
            )
          )}
        </nav>

        {NAV_SYSTEM.some((item) => canSee(staffRole, item.href)) ? (
          <>
            <p className="mt-6 px-3 pb-2 text-[10px] font-semibold tracking-[0.12em] text-zinc-400 uppercase">
              {t("navGroupSystem")}
            </p>
            <nav className="space-y-0.5">
              {NAV_SYSTEM.filter((item) => canSee(staffRole, item.href)).map(
                (item) => (
                  <NavLink
                    key={item.href}
                    href={item.href}
                    label={t(`nav.${item.key}`)}
                    icon={item.icon}
                    active={isActive(item.href)}
                    onClick={() => setMenuOpen(false)}
                  />
                )
              )}
            </nav>
          </>
        ) : null}
      </div>

      <div className="mt-auto space-y-1 border-t border-zinc-200/80 px-3 py-4">
        <Link
          href="/"
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium text-zinc-600 transition hover:bg-zinc-100/80 hover:text-zinc-950"
        >
          <ExternalLink className="size-4 text-zinc-400" />
          {t("backToSite")}
        </Link>
        <button
          type="button"
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium text-zinc-600 transition hover:bg-zinc-100/80 hover:text-zinc-950"
          onClick={() => {
            logout();
            router.replace("/admin");
          }}
        >
          <LogOut className="size-4 text-zinc-400" />
          {t("logout")}
        </button>
      </div>
    </div>
  );

  const bottomItems = NAV_BOTTOM.filter((item) => canSee(staffRole, item.href));

  return (
    <div className="min-h-svh bg-white lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-svh border-r border-zinc-200/80 bg-white lg:block">
        {sidebar}
      </aside>

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-[280px] border-r border-zinc-200/80 bg-white shadow-xl transition-transform duration-200 lg:hidden",
          menuOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {sidebar}
      </aside>

      {menuOpen && (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-zinc-900/25 backdrop-blur-[1px] lg:hidden"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/95 backdrop-blur-md">
          <div className="flex h-14 w-full items-center gap-3 px-4 sm:px-6 lg:h-16 lg:px-8 xl:px-10">
            <button
              type="button"
              className="inline-flex size-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="size-4" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-zinc-900 sm:text-[15px]">
                {pageTitle}
              </p>
            </div>
          </div>
        </header>

        <div className="w-full flex-1 px-4 py-8 pb-[calc(5.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-10 lg:px-8 lg:py-12 lg:pb-12 xl:px-10">
          {children}
        </div>
      </div>

      {bottomItems.length > 0 ? (
        <nav
          aria-label={t("navGroupOps")}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        >
          <ul className="mx-auto grid h-[3.75rem] max-w-lg grid-cols-4">
            {bottomItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              const badge =
                item.href === "/admin/bookings" ? unseenBookings : undefined;
              const showBadge = typeof badge === "number" && badge > 0;
              return (
                <li key={item.href} className="min-w-0">
                  <Link
                    href={item.href}
                    onClick={() => {
                      if (item.href === "/admin/bookings") {
                        markBookingsMenuSeen();
                      }
                    }}
                    className={cn(
                      "relative flex h-full flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-medium",
                      active ? "text-zinc-950" : "text-zinc-500"
                    )}
                  >
                    <span className="relative">
                      <Icon
                        className={cn(
                          "size-[1.35rem]",
                          active ? "text-amber-600" : "text-zinc-400"
                        )}
                      />
                      {showBadge ? (
                        <span className="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-semibold text-white tabular-nums">
                          {badge > 99 ? "99+" : badge}
                        </span>
                      ) : null}
                    </span>
                    <span className="max-w-full truncate">
                      {t(`nav.${item.key}`)}
                    </span>
                    {active ? (
                      <span
                        aria-hidden
                        className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-amber-500"
                      />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
