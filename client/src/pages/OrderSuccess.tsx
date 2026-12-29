import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle2, Navigation } from "lucide-react";
import { Link } from "wouter";
import { useEffect, useState } from "react";
import confetti from "canvas-confetti";
import { haptic } from "@/lib/native-app";
import { playUiSound } from "@/lib/ui-sound";

export default function OrderSuccess() {
  const searchParams = new URLSearchParams(window.location.search);
  const type = searchParams.get("type") || "orders";
  const orderId = searchParams.get("orderId");
  const payment = searchParams.get("payment");

  // The ✓ pops in a moment after the page opens (so it doesn't overlap the place-order
  // sound), together with the soft success sound and one short burst of confetti.
  // The confetti lasts as long as the sound (~1.3s), so both end together.
  const [checkIn, setCheckIn] = useState(false);
  useEffect(() => {
    haptic("success");
    const timer = setTimeout(() => {
      setCheckIn(true);
      playUiSound("success");
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const common = {
        particleCount: 45,
        spread: 60,
        startVelocity: 42,
        ticks: 80, // ~1.3s at 60fps, then every piece is gone
        gravity: 1.3,
        scalar: 0.9,
        colors: ['#26ccff', '#a25afd', '#ff5e7e', '#88ff5a', '#fcff42', '#ffa62d', '#ff36ff'],
      };
      confetti({ ...common, angle: 60, origin: { x: 0, y: 0.7 } });
      confetti({ ...common, angle: 120, origin: { x: 1, y: 0.7 } });
    }, 450);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="max-w-md mx-auto py-10 px-4 text-center">
      <Card>
        <CardContent className="p-6 md:p-8">
          <CheckCircle2
            className="h-16 w-16 text-green-500 mx-auto mb-4"
            style={{
              transform: checkIn ? "scale(1)" : "scale(0.2)",
              opacity: checkIn ? 1 : 0,
              transition: "transform 380ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 200ms ease-out",
            }}
          />
          <h1 className="text-2xl font-bold">Order placed!</h1>
          {orderId && (
            <p className="mt-1 text-sm font-medium text-muted-foreground">
              Order #{orderId.slice(-6).toUpperCase()}
            </p>
          )}
          <p className="text-muted-foreground mt-3 mb-6 text-sm">
            {payment === "cod"
              ? "Please keep cash ready for the delivery partner. "
              : payment === "online"
                ? "Payment received. "
              : payment === "free"
                ? "Nothing to pay, enjoy! "
                : ""}
            We'll notify you as your order moves.
          </p>
          <div className="flex flex-col gap-2">
            {orderId ? (
              <Link href={`/order/${orderId}/track`}>
                <Button className="w-full">
                  <Navigation className="mr-2 h-4 w-4" />
                  Track order live
                </Button>
              </Link>
            ) : (
              <Link href={`/my-bookings?tab=${type}`}>
                <Button className="w-full">View your orders</Button>
              </Link>
            )}
            <Link href="/">
              <Button variant="outline" className="w-full">Back to home</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
