// What a grocery order's status is called. A shop packs groceries, it doesn't cook them, so
// customers see: Order placed, Accepted, Packaging, Out for delivery, Delivered.
// The saved statuses stay the same for every order type (riders and reports depend on them):
// "ready_for_pickup" still tells delivery partners the bag is packed.

export type GroceryStage = "placed" | "accepted" | "packaging" | "out_for_delivery" | "delivered" | "cancelled";

export function groceryStage(status: string | null | undefined): GroceryStage {
  switch (status) {
    case "accepted":
    case "confirmed":
      return "accepted";
    case "preparing":
    case "ready_for_pickup":
    case "assigned":
    case "arrived_at_pickup":
      return "packaging";
    case "picked_up":
    case "out_for_delivery":
      return "out_for_delivery";
    case "delivered":
    case "completed":
      return "delivered";
    case "cancelled":
    case "declined":
      return "cancelled";
    default:
      return "placed";
  }
}

const CUSTOMER_LABEL: Record<GroceryStage, string> = {
  placed: "Order Placed",
  accepted: "Accepted",
  packaging: "Packaging",
  out_for_delivery: "Out for Delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

/** The status as the customer reads it. */
export const groceryStatusLabel = (status: string | null | undefined): string => CUSTOMER_LABEL[groceryStage(status)];

/** For the shop, manager and admin, who also need to know when the bag is packed. */
export const groceryStaffLabel = (status: string | null | undefined): string =>
  status === "ready_for_pickup" ? "Packed" : groceryStatusLabel(status);

/** The buttons the shop, manager and admin press on a grocery order. */
export const GROCERY_ACTION_LABEL: Record<string, string> = {
  accepted: "Accept Order",
  preparing: "Start Packaging",
  ready_for_pickup: "Packed",
};
