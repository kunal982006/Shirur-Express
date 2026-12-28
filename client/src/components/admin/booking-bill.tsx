// The final bill of a technician booking, shown beside it in the admin's list.
const rupees = (v: string | null) => `₹${(Number(v) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function BookingBill({ invoice }: {
  invoice: { totalAmount: string; serviceCharge: string; sparePartsTotal: string | null; paymentStatus: string | null };
}) {
  const paid = ["completed", "paid"].includes(invoice.paymentStatus || "");
  return (
    <div data-testid="booking-bill">
      <p className="text-[11px] text-gray-500">Total bill</p>
      <p className="text-lg font-bold text-gray-100">{rupees(invoice.totalAmount)}</p>
      <p className={`text-xs font-semibold ${paid ? "text-emerald-400" : "text-amber-400"}`}>{paid ? "Paid" : "Not paid"}</p>
      {Number(invoice.sparePartsTotal) > 0 && (
        <p className="text-[11px] text-gray-500">Service {rupees(invoice.serviceCharge)}<br />Parts {rupees(invoice.sparePartsTotal)}</p>
      )}
    </div>
  );
}
