// "Cancel order" for the customer. Shown only while the shop has not accepted the order.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, XCircle } from "lucide-react";
import api from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { canCustomerCancel, isPaidOnline } from "@shared/order-cancel";

type Props = {
  order: { id: string; status?: string | null; riderId?: string | null; razorpayPaymentId?: string | null };
  orderType: "grocery" | "restaurant" | "street_food";
  amount: string | number;
};

export function CancelOrderButton({ order, orderType, amount }: Props) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Closes by itself when the shop accepts while the question is on screen.
  if (!canCustomerCancel(order)) return null;
  const paid = isPaidOnline(order);

  const cancel = async () => {
    setBusy(true);
    try {
      const { data } = await api.post(`/customer/orders/${orderType}/${order.id}/cancel`);
      toast({ title: "Order cancelled", description: data.refund ? `Your ₹${amount} will be refunded.` : "You don't need to pay anything." });
      setOpen(false);
    } catch (error: any) {
      toast({ title: "Order not cancelled", description: error.response?.data?.message || "Check your connection and try again.", variant: "destructive" });
      if (error.response?.status === 409) setOpen(false);
    } finally {
      setBusy(false);
      queryClient.invalidateQueries({ queryKey: ["orderTracking", order.id] });
      queryClient.invalidateQueries({ queryKey: ["/api/customer/active-orders"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customer/restaurant-orders"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customer/grocery-orders"] });
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="h-11 w-full border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700" data-testid={`cancel-order-${order.id}`}>
          <XCircle className="mr-2 h-4 w-4" /> Cancel order
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this order?</AlertDialogTitle>
          <AlertDialogDescription>
            {paid
              ? `Your ₹${amount} will be refunded to the account you paid from. Banks usually take 5 to 7 working days.`
              : "The shop hasn't accepted it yet, so you can cancel for free."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Keep order</AlertDialogCancel>
          <Button variant="destructive" onClick={cancel} disabled={busy} data-testid="confirm-cancel-order">
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Yes, cancel
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
