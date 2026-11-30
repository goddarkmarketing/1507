"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { getOfficialVehiclePrice } from "@/lib/data/pricing";
import { getPromptPay } from "@/lib/data/payment";
import {
  getAmountDueNow,
  getRemainingBalance,
  type BookingService,
  type PaymentPlan,
} from "@/lib/booking/booking-mode";
import {
  getNightDriverSurcharge,
  isPickupInPast,
  toBangkokDateInput,
} from "@/lib/booking/booking-rules";
import { createRemoteBooking } from "@/lib/booking/remote/bookings-remote";
import { isBookingRemoteEnabled } from "@/lib/booking/remote/config";
import { notifyBookingCreated } from "@/lib/booking/remote/notify";
import {
  createQuotaSafeStorage,
  slimBookingsForStorage,
} from "@/lib/booking/slim-storage";
import {
  calculateRentalTotal,
  getDefaultRentalPackageId,
} from "@/lib/booking/rental-pricing";
import { getActiveCharterRates } from "@/lib/admin/settings-store";
import type {
  Booking,
  BookingLeg,
  BookingPayment,
  BookingType,
  CardPaymentDetails,
  PaymentMethod,
  TransferProof,
  VehicleCode,
} from "@/lib/types";

interface BookingDraft {
  service: BookingService;
  transferRef: string;
  rentalPackageId: string;
  rentalDays: number;
  type: BookingType;
  legs: Omit<BookingLeg, "price">[];
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  flightNumber: string;
  passengerCount: string;
  adultCount: string;
  childCount: string;
  infantCount: string;
  carSeatRequested: boolean;
  notes: string;
  paymentPlan: PaymentPlan | null;
  paymentMethod: PaymentMethod | null;
  card: CardPaymentDetails;
  transferBankSymbol: string | null;
  transferProof: TransferProof | null;
}

interface BookingStore {
  draft: BookingDraft;
  confirmedBookings: Booking[];
  setBookingType: (type: BookingType) => void;
  addLeg: () => void;
  removeLeg: (id: string) => void;
  updateLeg: (id: string, updates: Partial<Omit<BookingLeg, "price">>) => void;
  setCustomer: (
    field: keyof Pick<
      BookingDraft,
      | "customerName"
      | "customerEmail"
      | "customerPhone"
      | "flightNumber"
      | "passengerCount"
      | "adultCount"
      | "childCount"
      | "infantCount"
      | "notes"
    >,
    value: string
  ) => void;
  setCarSeatRequested: (value: boolean) => void;
  setService: (service: BookingService) => void;
  setRentalPackage: (packageId: string) => void;
  setRentalDays: (days: number) => void;
  setPaymentPlan: (plan: PaymentPlan) => void;
  setPaymentMethod: (method: PaymentMethod) => void;
  setCardField: (field: keyof CardPaymentDetails, value: string) => void;
  setTransferBank: (symbol: string) => void;
  setTransferProof: (proof: TransferProof | null) => void;
  confirmBooking: (options?: {
    omiseTokenId?: string;
    service?: BookingService;
  }) => Booking | null;
  /** Persist booking to cloud + notify (no-op if remote disabled). */
  syncBookingRemote: (
    booking: Booking,
    locale?: string
  ) => Promise<{ remote: boolean; error?: string }>;
  patchConfirmedBooking: (id: string, patch: Partial<Booking>) => void;
  getLegPrice: (leg: Omit<BookingLeg, "price">) => number;
  getTotalPrice: () => number;
  resetDraft: () => void;
  ensureTransferRef: () => void;
}

/** Stable initial leg — no Date/UUID so SSR and client match */
const INITIAL_LEG: Omit<BookingLeg, "price"> = {
  id: "leg-initial",
  fromId: "kbv-airport",
  toId: "krabi-town",
  date: "",
  time: "10:00",
  vehicleCode: "ECO",
};

const INITIAL_DRAFT: BookingDraft = {
  service: "transfer",
  transferRef: "",
  rentalPackageId: getDefaultRentalPackageId(),
  rentalDays: 1,
  type: "one-way",
  legs: [INITIAL_LEG],
  customerName: "",
  customerEmail: "",
  customerPhone: "",
  flightNumber: "",
  passengerCount: "",
  adultCount: "1",
  childCount: "0",
  infantCount: "0",
  carSeatRequested: false,
  notes: "",
  paymentPlan: "pay-driver",
  paymentMethod: "cash",
  card: {
    cardNumber: "",
    cardName: "",
    expiry: "",
    cvv: "",
  },
  transferBankSymbol: null,
  transferProof: null,
};

function parsePassengerCount(value: string): number | undefined {
  const count = Number.parseInt(value, 10);
  return Number.isFinite(count) && count > 0 ? count : undefined;
}

function parseNonNegInt(value: string): number {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function bookingPaxFields(draft: BookingDraft) {
  const adultCount = Math.max(1, parseNonNegInt(draft.adultCount) || 1);
  const childCount = parseNonNegInt(draft.childCount);
  const infantCount = parseNonNegInt(draft.infantCount);
  const total = adultCount + childCount + infantCount;
  return {
    passengerCount: total > 0 ? total : parsePassengerCount(draft.passengerCount) ?? adultCount,
    adultCount,
    ...(childCount > 0 ? { childCount } : {}),
    ...(infantCount > 0 ? { infantCount } : {}),
    ...(draft.carSeatRequested ? { carSeatRequested: true as const } : {}),
  };
}

function defaultPickupDate(): string {
  return toBangkokDateInput(new Date(Date.now() + 24 * 60 * 60 * 1000));
}

function createLeg(
  overrides: Partial<Omit<BookingLeg, "price">> = {}
): Omit<BookingLeg, "price"> {
  return {
    id: crypto.randomUUID(),
    fromId: "kbv-airport",
    toId: "krabi-town",
    date: defaultPickupDate(),
    time: "10:00",
    vehicleCode: "ECO",
    ...overrides,
  };
}

function createDefaultDraft(): BookingDraft {
  return {
    ...INITIAL_DRAFT,
    transferRef: generateBookingNumber(),
    legs: [{ ...INITIAL_LEG, id: crypto.randomUUID(), date: defaultPickupDate() }],
    rentalPackageId: getDefaultRentalPackageId(),
  };
}

function generateBookingNumber(): string {
  const date = new Date();
  const prefix = "KLT";
  const stamp = date.toISOString().slice(2, 10).replace(/-/g, "");
  const rand = Math.floor(Math.random() * 9000 + 1000);
  return `${prefix}${stamp}${rand}`;
}

export const useBookingStore = create<BookingStore>()(
  persist(
    (set, get) => ({
      draft: INITIAL_DRAFT,
      confirmedBookings: [],

      setBookingType: (type) =>
        set((state) => {
          let legs = [...state.draft.legs];
          if (type === "one-way") {
            legs = [legs[0] ?? createLeg()];
          } else if (type === "round-trip") {
            const first = legs[0] ?? createLeg();
            const existingReturn = legs[1];
            const returnLeg = createLeg({
              ...(existingReturn ?? {}),
              id: existingReturn?.id ?? crypto.randomUUID(),
              fromId: first.toId,
              toId: first.fromId,
              date:
                existingReturn?.date ||
                first.date ||
                defaultPickupDate(),
              time: existingReturn?.time || "14:00",
              vehicleCode: first.vehicleCode,
            });
            legs = [first, returnLeg];
          }
          return { draft: { ...state.draft, type, legs } };
        }),

      addLeg: () =>
        set((state) => ({
          draft: {
            ...state.draft,
            legs: [...state.draft.legs, createLeg()],
          },
        })),

      removeLeg: (id) =>
        set((state) => ({
          draft: {
            ...state.draft,
            legs: state.draft.legs.filter((l) => l.id !== id),
          },
        })),

      updateLeg: (id, updates) =>
        set((state) => ({
          draft: {
            ...state.draft,
            legs: state.draft.legs.map((l) =>
              l.id === id ? { ...l, ...updates } : l
            ),
          },
        })),

      setCustomer: (field, value) =>
        set((state) => ({
          draft: { ...state.draft, [field]: value },
        })),

      setCarSeatRequested: (value) =>
        set((state) => ({
          draft: { ...state.draft, carSeatRequested: value },
        })),

      setService: (service) =>
        set((state) => ({
          draft: { ...state.draft, service },
        })),

      setRentalPackage: (packageId) =>
        set((state) => ({
          draft: { ...state.draft, rentalPackageId: packageId },
        })),

      setRentalDays: (days) =>
        set((state) => ({
          draft: {
            ...state.draft,
            rentalDays: Math.min(30, Math.max(1, days)),
          },
        })),

      setPaymentPlan: (plan) =>
        set((state) => ({
          draft: {
            ...state.draft,
            paymentPlan: plan,
            ...(plan === "pay-driver"
              ? {
                  paymentMethod: "cash" as const,
                  transferBankSymbol: null,
                  transferProof: null,
                }
              : state.draft.paymentMethod === "cash"
                ? { paymentMethod: null }
                : {}),
          },
        })),

      setPaymentMethod: (method) =>
        set((state) => ({
          draft: {
            ...state.draft,
            paymentMethod: method,
            ...(method !== "bank-transfer" ? { transferBankSymbol: null } : {}),
            ...(method !== "bank-transfer" && method !== "promptpay"
              ? { transferProof: null }
              : {}),
          },
        })),

      setCardField: (field, value) =>
        set((state) => ({
          draft: {
            ...state.draft,
            card: { ...state.draft.card, [field]: value },
          },
        })),

      setTransferBank: (symbol) =>
        set((state) => ({
          draft: { ...state.draft, transferBankSymbol: symbol },
        })),

      setTransferProof: (proof) =>
        set((state) => ({
          draft: { ...state.draft, transferProof: proof },
        })),

      getLegPrice: (leg) => {
        if (get().draft.service === "rental") {
          return 0;
        }
        if (
          get().draft.type === "daily-charter" ||
          get().draft.type === "hourly-charter"
        ) {
          const rates = getActiveCharterRates();
          const base =
            get().draft.type === "daily-charter"
              ? rates.daily
              : rates.hourly * rates.hourlyMinHours;
          const multipliers: Record<VehicleCode, number> = {
            ECO: 1,
            PREM: 1.25,
            SUV: 1.4,
            VAN: 1.6,
            VIP: 2,
            EXE: 2.2,
            SIG: 2.5,
            BUS: 3,
          };
          return Math.round(base * (multipliers[leg.vehicleCode] ?? 1));
        }
        return getOfficialVehiclePrice(leg.fromId, leg.toId, leg.vehicleCode) ?? 0;
      },

      getTotalPrice: () => {
        const { draft, getLegPrice } = get();
        if (draft.service === "rental") {
          return calculateRentalTotal(draft.rentalPackageId, draft.rentalDays);
        }
        const quotePending =
          draft.type !== "daily-charter" &&
          draft.type !== "hourly-charter" &&
          draft.legs.some(
            (leg) =>
              getOfficialVehiclePrice(leg.fromId, leg.toId, leg.vehicleCode) ==
              null
          );
        if (quotePending) return 0;
        const legsTotal = draft.legs.reduce(
          (sum, leg) => sum + getLegPrice(leg),
          0
        );
        return legsTotal + getNightDriverSurcharge(draft.legs);
      },

      patchConfirmedBooking: (id, patch) =>
        set((state) => ({
          confirmedBookings: state.confirmedBookings.map((b) =>
            b.id === id ? { ...b, ...patch } : b
          ),
        })),

      confirmBooking: (options) => {
        const { draft, getLegPrice, getTotalPrice } = get();
        if (!draft.customerName || !draft.customerEmail || !draft.customerPhone) {
          return null;
        }
        const paxFields = bookingPaxFields(draft);
        if (!(paxFields.passengerCount > 0)) {
          return null;
        }
        if (!draft.paymentPlan) {
          return null;
        }
        if (!draft.paymentMethod) {
          return null;
        }
        if (draft.legs.some((leg) => isPickupInPast(leg.date, leg.time))) {
          return null;
        }

        const quotePending =
          (options?.service ?? draft.service) !== "rental" &&
          draft.type !== "daily-charter" &&
          draft.type !== "hourly-charter" &&
          draft.legs.some(
            (leg) =>
              getOfficialVehiclePrice(leg.fromId, leg.toId, leg.vehicleCode) ==
              null
          );

        if (quotePending) {
          const legs: BookingLeg[] = draft.legs.map((leg) => ({
            ...leg,
            price: 0,
          }));
          const bookingNumber = draft.transferRef || generateBookingNumber();
          const booking: Booking = {
            id: crypto.randomUUID(),
            bookingNumber,
            type: draft.type,
            service: options?.service ?? draft.service,
            paymentPlan: "pay-driver",
            legs,
            customerName: draft.customerName,
            customerEmail: draft.customerEmail,
            customerPhone: draft.customerPhone,
            flightNumber: draft.flightNumber || undefined,
            ...paxFields,
            notes: draft.notes || undefined,
            totalPrice: 0,
            priceStatus: "pending",
            amountDueNow: 0,
            createdAt: new Date().toISOString(),
            status: "pending",
            payment: {
              method: "cash",
              summary: "Awaiting admin price quote",
              status: "awaiting-transfer",
              amountDue: 0,
            },
          };
          set((state) => ({
            confirmedBookings: [booking, ...state.confirmedBookings],
            draft: createDefaultDraft(),
          }));
          return booking;
        }

        const isPayDriver = draft.paymentPlan === "pay-driver";

        if (!isPayDriver && draft.paymentMethod === "bank-transfer") {
          if (!draft.transferBankSymbol || !draft.transferProof) {
            return null;
          }
        }

        if (!isPayDriver && draft.paymentMethod === "promptpay") {
          if (!draft.transferProof) {
            return null;
          }
        }

        if (draft.paymentMethod === "card") {
          const digits = draft.card.cardNumber.replace(/\s/g, "");
          if (
            digits.length < 15 ||
            !draft.card.cardName.trim() ||
            draft.card.expiry.length < 4 ||
            draft.card.cvv.length < 3
          ) {
            return null;
          }
        }

        const legs: BookingLeg[] = draft.legs.map((leg) => ({
          ...leg,
          price: getLegPrice(leg),
        }));

        const service = options?.service ?? draft.service;

        const serviceCharge =
          service === "rental" ? 0 : getNightDriverSurcharge(legs);
        const totalPrice = getTotalPrice();
        const paymentPlan = draft.paymentPlan;
        const amountDueNow = getAmountDueNow(totalPrice, service, paymentPlan);
        const balanceDue = getRemainingBalance(totalPrice, service, paymentPlan);
        const bookingNumber = draft.transferRef || generateBookingNumber();
        const createdAt = new Date().toISOString();

        const paymentBase = {
          amountDue: amountDueNow,
          ...(balanceDue > 0 ? { balanceDue } : {}),
        };

        let payment: BookingPayment;
        if (isPayDriver || draft.paymentMethod === "cash") {
          payment = {
            method: "cash",
            summary: "Pay driver in cash (awaiting staff confirmation)",
            status: "awaiting-transfer",
            ...paymentBase,
          };
        } else if (draft.paymentMethod === "bank-transfer") {
          payment = {
            method: "bank-transfer",
            summary:
              paymentPlan === "deposit"
                ? `Deposit ฿${amountDueNow} via ${draft.transferBankSymbol} (pending verification)`
                : `Bank transfer ${draft.transferBankSymbol} (pending verification)`,
            status: "awaiting-transfer",
            bankSymbol: draft.transferBankSymbol ?? undefined,
            transferProof: draft.transferProof ?? undefined,
            ...paymentBase,
          };
        } else if (draft.paymentMethod === "card") {
          const last4 = draft.card.cardNumber.replace(/\s/g, "").slice(-4);
          payment = {
            method: "card",
            summary: options?.omiseTokenId
              ? `Card **** ${last4} (Omise)`
              : `Card **** ${last4} (pending verification)`,
            status: "awaiting-transfer",
            omiseTokenId: options?.omiseTokenId,
            ...paymentBase,
          };
        } else {
          payment = {
            method: "promptpay",
            summary:
              paymentPlan === "deposit"
                ? `Deposit ฿${amountDueNow} via PromptPay ${getPromptPay().id} (pending verification)`
                : `PromptPay ${getPromptPay().id} (pending verification)`,
            status: "awaiting-transfer",
            transferProof: draft.transferProof ?? undefined,
            ...paymentBase,
          };
        }

        const booking: Booking = {
          id: crypto.randomUUID(),
          bookingNumber,
          type: draft.type,
          service,
          paymentPlan,
          legs,
          customerName: draft.customerName,
          customerEmail: draft.customerEmail,
          customerPhone: draft.customerPhone,
          flightNumber: draft.flightNumber || undefined,
          ...paxFields,
          notes: draft.notes || undefined,
          totalPrice,
          priceStatus: "official",
          ...(serviceCharge > 0 ? { serviceCharge } : {}),
          amountDueNow,
          ...(balanceDue > 0 ? { balanceDue } : {}),
          ...(service === "rental"
            ? {
                rentalPackageId: draft.rentalPackageId,
                rentalDays: draft.rentalDays,
              }
            : {}),
          createdAt,
          status: "pending",
          payment,
        };

        set((state) => ({
          confirmedBookings: [booking, ...state.confirmedBookings],
          draft: createDefaultDraft(),
        }));

        return booking;
      },

      syncBookingRemote: async (booking, _locale = "en") => {
        if (!isBookingRemoteEnabled()) {
          return { remote: false };
        }
        const result = await createRemoteBooking(booking);
        if (!result.ok) {
          return { remote: false, error: result.error };
        }
        // Customer notify/links always English, even if the guest booked in Thai.
        await notifyBookingCreated(booking, "en");
        return { remote: true };
      },

      resetDraft: () => set({ draft: createDefaultDraft() }),

      ensureTransferRef: () =>
        set((state) => {
          if (state.draft.transferRef) return state;
          return {
            draft: {
              ...state.draft,
              transferRef: generateBookingNumber(),
            },
          };
        }),
    }),
    {
      name: "krabi-links-bookings",
      version: 1,
      migrate: (persisted) => {
        const state = (persisted ?? {}) as { confirmedBookings?: unknown };
        // Production cutover: clear local demo/QA confirmed bookings.
        return {
          ...state,
          confirmedBookings: [],
        };
      },
      storage: createJSONStorage(createQuotaSafeStorage),
      // Draft must not persist — it caused SSR/client price mismatches
      partialize: (state) => ({
        confirmedBookings: slimBookingsForStorage(state.confirmedBookings),
      }),
    }
  )
);

/** Wait until localStorage rehydration finishes (for voucher page). */
export function useBookingStoreHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const finish = () => setHydrated(true);

    if (useBookingStore.persist.hasHydrated()) {
      finish();
      return;
    }

    return useBookingStore.persist.onFinishHydration(finish);
  }, []);

  return hydrated;
}

export function getBookingByNumber(
  bookingNumber: string,
  bookings: Booking[]
): Booking | undefined {
  return bookings.find((b) => b.bookingNumber === bookingNumber);
}
