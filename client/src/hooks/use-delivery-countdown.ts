import { useEffect, useRef, useState } from "react";
import { deliveryCountdown, type Countdown, type CountdownOrder } from "@shared/fast-delivery";

/**
 * The 20-minute countdown for an order, updated every second.
 * serverNow (ms) is the server's clock when the order data was fetched: it corrects
 * phones whose clock is a few minutes off, so everyone sees the same minutes.
 */
export function useDeliveryCountdown(order: CountdownOrder | null | undefined, serverNow?: number | null): Countdown | null {
  const offset = useRef(0);
  useEffect(() => {
    if (serverNow) offset.current = serverNow - Date.now();
  }, [serverNow]);

  const compute = () => (order ? deliveryCountdown(order, Date.now() + offset.current) : null);
  const [countdown, setCountdown] = useState<Countdown | null>(compute);

  useEffect(() => {
    setCountdown(compute());
    if (!order) return;
    const timer = window.setInterval(() => setCountdown(compute()), 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.status, order?.createdAt, order?.readyAt, order?.deliveryMode, order?.orderType, serverNow]);

  return countdown;
}
