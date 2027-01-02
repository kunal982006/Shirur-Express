// Shown to anyone who opens the grocery section while its products are being updated.
import { useState } from "react";
import { useLocation } from "wouter";
import { Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";

export function MaintenancePopup() {
  const [open, setOpen] = useState(true);
  const [, navigate] = useLocation();
  const { user } = useAuth();
  // The admin can close it and check the products; customers go back to the home page.
  const isAdmin = user?.role === "admin";
  const close = () => (isAdmin ? setOpen(false) : navigate("/"));

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-[340px] rounded-3xl p-6 text-center" data-testid="grocery-maintenance-popup">
        <DialogHeader className="items-center space-y-3 text-center sm:text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-100">
            <Wrench className="h-8 w-8 text-amber-600" />
          </span>
          <DialogTitle className="text-xl font-extrabold">Grocery is under maintenance</DialogTitle>
          <DialogDescription className="text-[15px] leading-relaxed text-gray-600">
            We are updating our product list for you.
            <span className="mt-2 block font-bold text-gray-900">It will be live on Monday morning at 9 AM.</span>
            <span className="mt-2 block">किराणा सेवा सोमवारी सकाळी 9 वाजता सुरू होईल.</span>
          </DialogDescription>
        </DialogHeader>
        <Button className="mt-2 h-12 w-full rounded-xl bg-[#0C831F] text-base font-bold text-white hover:bg-[#0a6e1a]" onClick={close}>
          {isAdmin ? "Close and check products" : "OK, go to Home"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
