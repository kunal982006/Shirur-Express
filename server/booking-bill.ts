// The bill of a service booking. The admin and the manager can make it at any time, even before
// the work starts, and change it until it is paid. Paying an early bill does not finish the job:
// the booking closes only when the work is done and the bill is paid.

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { storage } from "./storage";
import { sendPushNotification } from "./firebase";
import { bookings, deliveryBills, invoices } from "@shared/schema";
import { CLOSED_BOOKING_STATUSES, isManagedService } from "@shared/manager";

export class BookingBillError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const money = z.coerce.number().min(0).max(1_000_000);
export const bookingBillSchema = z.object({
  serviceCharge: money,
  spareParts: z.array(z.object({ part: z.string().trim().min(1, "Write the part's name.").max(60), cost: money })).max(40).default([]),
  payment: z.enum(["cash", "online", "later"]),
});
export type BookingBillInput = z.infer<typeof bookingBillSchema>;

const WORK_DONE_STATUSES = ["awaiting_billing", "pending_payment"];

/** Makes the booking's bill, or changes it while it is unpaid. `workDone` also finishes the job. */
export async function saveBookingBill(bookingId: string, input: BookingBillInput, by: { workDone: boolean; role: "admin" | "manager" }) {
  const partsTotal = input.spareParts.reduce((sum, p) => sum + p.cost, 0);
  const total = input.serviceCharge + partsTotal;
  if (total <= 0) throw new BookingBillError(400, "Enter the bill amount.");
  const paid = input.payment !== "later";

  return db.transaction(async (tx) => {
    // The lock means a double tap can't make two bills.
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for("update");
    if (!booking || (by.role === "manager" && !isManagedService(booking.serviceType))) throw new BookingBillError(404, "Booking not found.");
    const status = booking.status || "pending";
    if (CLOSED_BOOKING_STATUSES.includes(status)) throw new BookingBillError(409, `This booking is already ${status}.`);
    if (!booking.providerId) throw new BookingBillError(409, "Assign a technician first, then make the bill.");
    if (by.workDone && status === "pending_payment") throw new BookingBillError(409, "The bill is already made.");

    const values = {
      providerId: booking.providerId,
      sparePartsDetails: input.spareParts, sparePartsTotal: partsTotal.toFixed(2),
      serviceCharge: input.serviceCharge.toFixed(2), totalAmount: total.toFixed(2),
      paymentStatus: paid ? "completed" : "pending",
      razorpayPaymentId: paid ? (input.payment === "cash" ? "COD" : "STAFF_CONFIRMED") : null,
      razorpayOrderId: null, // a payment started for the old amount must not settle the new one
    };
    const [old] = booking.invoiceId ? await tx.select().from(invoices).where(eq(invoices.id, booking.invoiceId)).for("update") : [];
    const lines = (charge: unknown, parts: { part: string; cost: number }[] | null | undefined) =>
      JSON.stringify([Number(charge), (parts || []).map((p) => [p.part, Number(p.cost)])]);
    const changed = !old || lines(old.serviceCharge, old.sparePartsDetails) !== lines(input.serviceCharge, input.spareParts);

    let invoiceId: string;
    if (old) {
      if (old.paymentStatus === "completed") throw new BookingBillError(409, "This bill is already paid, so it can't be changed.");
      if (old.paymentStatus === "awaiting_confirmation" && (changed || !paid)) {
        throw new BookingBillError(409, "The customer says they have paid this bill. Check the payment and mark it as received first.");
      }
      if (changed) {
        const [printed] = await tx.select({ id: deliveryBills.id }).from(deliveryBills)
          .where(and(eq(deliveryBills.sourceType, "booking"), eq(deliveryBills.sourceId, bookingId))).limit(1);
        if (printed) throw new BookingBillError(409, "This bill is already printed, so the amount can't be changed.");
      }
      await tx.update(invoices).set(values).where(eq(invoices.id, old.id));
      invoiceId = old.id;
    } else {
      const [created] = await tx.insert(invoices).values({ ...values, bookingId, userId: booking.userId }).returning({ id: invoices.id });
      invoiceId = created.id;
    }

    const workDone = by.workDone || WORK_DONE_STATUSES.includes(status);
    const nextStatus = workDone ? (paid ? "completed" : "pending_payment") : status;
    await tx.update(bookings).set({
      invoiceId, status: nextStatus, ...(paid ? { paymentMethod: input.payment === "cash" ? "cod" : "online" } : {}),
    }).where(eq(bookings.id, bookingId));
    return { invoiceId, userId: booking.userId, total, paid, changed, isNew: !old, status: nextStatus };
  });
}

/** The work is done. Closes the booking if its bill is paid, otherwise waits for the payment.
 *  Returns null when the booking has no bill yet. */
export async function finishBilledBooking(bookingId: string): Promise<{ status: "completed" | "pending_payment"; total: number } | null> {
  return db.transaction(async (tx) => {
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for("update");
    if (!booking?.invoiceId || CLOSED_BOOKING_STATUSES.includes(booking.status || "")) return null;
    const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, booking.invoiceId)).for("update");
    if (!invoice) return null;
    const status = invoice.paymentStatus === "completed" ? "completed" as const : "pending_payment" as const;
    await tx.update(bookings).set({ status }).where(eq(bookings.id, bookingId));
    return { status, total: Number(invoice.totalAmount) };
  });
}

/** True once the customer has paid, or says they have: such a booking isn't cancelled without a call. */
export async function hasPaidBill(booking: { invoiceId: string | null }): Promise<boolean> {
  const invoice = booking.invoiceId ? await storage.getInvoice(booking.invoiceId) : undefined;
  return ["completed", "awaiting_confirmation"].includes(invoice?.paymentStatus || "");
}

/** Tells the customer about the bill. A tap opens it. Never throws. */
export async function notifyBill(bill: { userId: string; invoiceId: string }, bookingId: string, title: string, body: string) {
  try {
    const customer = await storage.getUser(bill.userId);
    if (!customer?.fcmToken) return;
    await sendPushNotification(customer.fcmToken, {
      type: "ORDER_UPDATE", title, body,
      data: { type: "BOOKING_BILL", title, body, bookingId, navigateTo: `/pay/invoice/${bill.invoiceId}` },
    });
  } catch (e: any) {
    console.error("[Booking Bill] Customer notification failed (non-critical):", e?.message);
  }
}
