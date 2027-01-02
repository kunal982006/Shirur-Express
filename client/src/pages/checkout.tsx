import { gstPercentOf } from "@shared/gst";
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Link, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { useCartStore } from "@/hooks/use-cart-store";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, ShoppingCart, Minus, Plus, Trash2, Loader2, MapPin, AlertCircle, Ban, Clock, CalendarClock, Zap, Tag, X, CheckCircle2, ChevronRight, Gift } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

// --- NAYE IMPORTS ---
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form } from "@/components/ui/form";
import api from "@/lib/api"; // API client
import { useAuth } from "@/hooks/use-auth"; // User details ke liye
import { calculateDistance, estimateDelivery, formatDistance } from "@/lib/location";
import { formatFullAddress, shortAddress, useDeliveryAddress } from "@/hooks/use-delivery-address";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CurrentLocationPrompt } from "@/components/address/CurrentLocationPrompt";
import { withDeliveryPin } from "@shared/delivery-address";
import { trackEvent, FacebookStandardEvent } from "@/lib/facebook-pixel";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { GMART_HOURS_TEXT, GMART_MAINTENANCE_TEXT } from "@shared/gmart-hours";
import { priceOrder, normalizeCouponCode, SMALL_ORDER_FREE_FROM, CONVENIENCE_FEE, DELIVERY_FEE, type CouponRules } from "@shared/coupons";
import { GMART_DELIVERY_FEE } from "@shared/grocery-pricing";
import { playUiSound } from "@/lib/ui-sound";
import SmallOrderFeeNudge, { menuPathForCart } from "@/components/SmallOrderFeeNudge";
import { COINS_FOR_FREE_DELIVERY, coinsEarnedFor, redeemCoinsForDelivery } from "@shared/coins";
import { COIN_WALLET_KEY, useCoinWallet } from "@/hooks/use-coins";
import CoinCheckoutCard from "@/components/coins/CoinCheckoutCard";
import CheckoutPromo from "@/components/CheckoutPromo";
import { clearPromoReturn } from "@/lib/promo-return";
// --- IMPORTS KHATAM ---


// Quick picks / examples for "Ordering for someone else?"
const RECEIVER_EXAMPLES = ["Mom", "Dad", "Sister", "Brother", "Grandma", "Grandpa", "Wife", "Husband", "Son", "Daughter", "Friend"];
// Delivery Address ke liye Schema
const checkoutSchema = z.object({
  deliveryMode: z.enum(["now", "scheduled"]).default("now"),
  scheduledDeliveryTime: z.string().optional(),
});

type CheckoutFormValues = z.infer<typeof checkoutSchema>;

// A coupon as the server describes it (POST /coupons/validate, GET /coupons/available).
type AppliedCoupon = CouponRules & { description: string; summary: string };
type CouponOffer = AppliedCoupon & { firstOrderOnly: boolean; endsAt: string | null };

// Yeh function Razorpay script load hone ka wait karega
const loadRazorpayScript = () => {
  return new Promise((resolve) => {
    if (document.getElementById('razorpay-checkout-js')) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.id = "razorpay-checkout-js";
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => {
      resolve(true);
    };
    script.onerror = () => {
      resolve(false);
    };
    document.body.appendChild(script);
  });
};


const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.shirurexpress.app";

export default function Checkout() {
  const [, setLocation] = useLocation();
  const { user } = useAuth(); // Logged in user ko get karo
  const { items, removeItem, updateQuantity, getTotalPrice, clearCart } = useCartStore();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<"now" | "scheduled">("now");
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [customTime, setCustomTime] = useState<string>("");
  // "Order for someone else": the receiver's name and number go with the address for the rider.
  const [forSomeone, setForSomeone] = useState(false);
  // The fixed bottom bar (payment options + Pay) grows with the cash note; keep the page clear of it.
  const payBarRef = useRef<HTMLDivElement>(null);
  const [payBarHeight, setPayBarHeight] = useState(0);
  useEffect(() => {
    const bar = payBarRef.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setPayBarHeight(bar.offsetHeight));
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);
  // Back at the checkout: a banner's "return here" is used up.
  useEffect(() => { clearPromoReturn(); }, []);
  // The option appears only after the customer taps "Change" on the address.
  const [addressChangeTapped, setAddressChangeTapped] = useState(false);
  const [receiverName, setReceiverName] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  const [exampleIndex, setExampleIndex] = useState(0);
  // Cycle the example in the empty name box: आई, बाबा, ताई ...
  useEffect(() => {
    if (!forSomeone || receiverName) return;
    const id = window.setInterval(() => setExampleIndex((i) => (i + 1) % RECEIVER_EXAMPLES.length), 1400);
    return () => window.clearInterval(id);
  }, [forSomeone, receiverName]);

  // Generate time slots from next full hour up to 10 PM
  const generateTimeSlots = () => {
    const slots: string[] = [];
    const now = new Date();
    let nextHour = new Date(now);
    nextHour.setMinutes(0, 0, 0);
    nextHour.setHours(nextHour.getHours() + 1);

    const endHour = 22; // 10 PM

    while (nextHour.getHours() <= endHour && nextHour.getHours() > 0) {
      const hours = nextHour.getHours();
      const amPm = hours >= 12 ? 'PM' : 'AM';
      const displayHour = hours > 12 ? hours - 12 : hours === 0 ? 12 : hours;
      slots.push(`${displayHour}:00 ${amPm}`);
      nextHour.setHours(nextHour.getHours() + 1);
    }
    return slots;
  };

  const timeSlots = generateTimeSlots();
  const [chosenPaymentMethod, setPaymentMethod] = useState<"upi" | "online" | "cod">("upi");
  // Android app versions before native Razorpay Checkout can't show UPI apps
  const isOutdatedApp = !!(window as any).AndroidApp && !(window as any).AndroidApp.startRazorpayPayment;
  const [codConfirmed, setCodConfirmed] = useState(false);

  // --- LOCATION & FEE STATE ---
  // Saved delivery address (chosen once, reused until the customer changes it)
  const { address: savedAddress, openSheet: openAddressSheet } = useDeliveryAddress();
  const userLocation = savedAddress ? { lat: savedAddress.lat, lng: savedAddress.lng } : null;
  const [distanceInMeters, setDistanceInMeters] = useState<number | null>(null);

  // Fetch Provider Details to get coordinates
  const { data: provider } = useQuery({
    queryKey: ['/api/service-providers', items[0]?.providerId],
    queryFn: async () => {
      if (!items[0]?.providerId) return null;
      const res = await api.get(`/service-providers/${items[0].providerId}`);
      return res.data;
    },
    enabled: !!items[0]?.providerId
  });

  // --- PLATFORM STATUS CHECK ---
  const { data: platformStatus } = useQuery<{ servicesEnabled: boolean; groceryEnabled?: boolean; gmartWithinHours?: boolean; gmartMaintenance?: boolean; foodPause?: { active: boolean; message: string } }>({
    queryKey: ['/api/platform-status'],
    queryFn: () => api.get('/platform-status').then(r => r.data),
    refetchInterval: 30000,
  });
  const servicesClosed = platformStatus?.servicesEnabled === false;
  const hasFoodItems = items.some(item => item.itemType === 'street_food' || item.itemType === 'restaurant');
  const foodPaused = hasFoodItems && platformStatus?.foodPause?.active === true;
  const [foodPauseMessage, setFoodPauseMessage] = useState<string | null>(null);

  // Calculate Distance when locations are available
  useEffect(() => {
    if (userLocation && provider && provider.latitude && provider.longitude) {
      const dist = calculateDistance(
        userLocation.lat,
        userLocation.lng,
        parseFloat(provider.latitude),
        parseFloat(provider.longitude)
      );
      setDistanceInMeters(dist);
    }
  }, [userLocation?.lat, userLocation?.lng, provider]);
  const deliveryEstimate = estimateDelivery(userLocation, provider);

  // Fees calculation
  const subtotal = getTotalPrice();

  // --- COUPONS ---
  // Food (restaurants, street food) and grocery (GMart, cakes) orders take different coupons.
  const couponScope: "food" | "grocery" = hasFoodItems ? "food" : "grocery";
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponOpen, setCouponOpen] = useState(false);
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const { data: couponOffers = [] } = useQuery<CouponOffer[]>({
    queryKey: ['/api/coupons/available', couponScope],
    queryFn: () => api.get(`/coupons/available?scope=${couponScope}`).then(r => Array.isArray(r.data) ? r.data : []),
    enabled: !!user && items.length > 0,
    staleTime: 60000,
  });

  const applyCoupon = async (rawCode: string) => {
    const code = normalizeCouponCode(rawCode);
    if (!code) {
      setCouponError("Enter a coupon code.");
      return;
    }
    setIsApplyingCoupon(true);
    setCouponError(null);
    try {
      const res = await api.post("/coupons/validate", { code, scope: couponScope, subtotal });
      setAppliedCoupon(res.data.coupon);
      setCouponInput("");
      toast({ title: `🎉 ${res.data.coupon.code} applied`, description: `You save ₹${res.data.pricing.discount.toFixed(2)} on this order.` });
    } catch (error: any) {
      setCouponError(error.response?.data?.message || error.message || "Could not apply this coupon.");
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponError(null);
  };

  // The coupon stays applied if the cart drops below its minimum, but gives nothing until it's met again.
  const couponNeedsMore = appliedCoupon ? Math.max(0, appliedCoupon.minOrderAmount - subtotal) : 0;
  const activeCoupon = appliedCoupon && couponNeedsMore === 0 ? appliedCoupon : null;
  // G-Mart grocery orders have their own delivery fee (items without a type come from G-Mart).
  const isGmartCart = items.length > 0 && items.every(item => !item.itemType || item.itemType === 'grocery');
  const gmartClosed = isGmartCart && platformStatus?.groceryEnabled === false;
  const orderDeliveryFee = isGmartCart ? GMART_DELIVERY_FEE : DELIVERY_FEE;
  // GST: only restaurant orders from a shop that charges it (Sangram Palace, 5%).
  const isRestaurantCart = items.length > 0 && items.every(item => item.itemType === 'restaurant');
  const gstPercent = isRestaurantCart ? gstPercentOf(provider) : 0;
  const couponPricing = priceOrder(subtotal, activeCoupon, orderDeliveryFee, gstPercent);

  // --- EXPRESS COINS (restaurant & street food only) ---
  const { data: coinWallet } = useCoinWallet();
  const coinBalance = coinWallet?.balance ?? 0;
  const [useCoinsWanted, setUseCoinsWanted] = useState(false);
  const deliveryFreeByCoupon = couponPricing.deliveryDiscount >= couponPricing.deliveryFee;
  const useCoins = hasFoodItems && useCoinsWanted && !deliveryFreeByCoupon && coinBalance >= COINS_FOR_FREE_DELIVERY;
  const pricing = useCoins ? redeemCoinsForDelivery(couponPricing) : couponPricing;
  const coinsToEarn = hasFoodItems ? coinsEarnedFor(pricing) : 0;
  const convenienceFee = pricing.convenienceFee; // Flat convenience fee on every order


  // Determine Delivery Fee directly based on item type
  const isGrocery = isGmartCart;
  const GROCERY_MIN_ORDER = 50; // Minimum order amount for GMart grocery
  const isBelowMinOrder = isGrocery && subtotal < GROCERY_MIN_ORDER;
  const isCake = items.some(item => item.itemType === 'cake');

  // Flat delivery fee (DELIVERY_FEE) for all orders (a coupon may waive it)
  const deliveryFee = pricing.deliveryFee;

  // Deliverability Check - DISABLED FOR LAUNCH (no distance limit)
  // TODO: Re-enable distance limit after launch period
  let isDeliverable = true; // Always deliverable during launch period
  let distanceInKm = 0;

  if (distanceInMeters !== null) {
    distanceInKm = distanceInMeters / 1000;
    // DISTANCE LIMIT DISABLED FOR LAUNCH - Previously: if (distanceInKm > 10) isDeliverable = false;
  }

  const total = pricing.total;
  // A coupon covered everything: no payment to choose, the order goes in as cash with ₹0 to collect.
  const nothingToPay = items.length > 0 && total <= 0;
  const paymentMethod = nothingToPay ? "cod" : chosenPaymentMethod;

  // Form setup
  const form = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      deliveryMode: "now",
      scheduledDeliveryTime: "",
    },
  });

  useEffect(() => {
    if (items.length === 0 && !isPlacingOrder) {
      setLocation('/', { replace: true });
    }
  }, [items.length, setLocation, isPlacingOrder]);

  // Track InitiateCheckout for Meta Ads
  useEffect(() => {
    if (items.length > 0) {
      trackEvent(FacebookStandardEvent.InitiateCheckout, {
        content_ids: items.map(item => String(item.id)),
        content_type: 'product',
        num_items: items.reduce((sum, item) => sum + item.quantity, 0),
        value: getTotalPrice(),
        currency: 'INR',
      });
    }
  }, []); // Only fire once on mount

  // --- YEH FUNCTION POORA NAYA HAI ---
  const onSubmit = async (values: CheckoutFormValues) => {
    if (paymentMethod === "upi" && isOutdatedApp) {
      toast({
        title: "Update the app for UPI",
        description: "Please update Shirur Express from the Play Store to pay with UPI, or choose Cards / Cash on Delivery.",
        variant: "destructive",
      });
      return;
    }
    if (!savedAddress) {
      toast({ title: "Address Required", description: "Please select your delivery address.", variant: "destructive" });
      openAddressSheet();
      return;
    }
    const receiverDigits = receiverPhone.replace(/\D/g, "").slice(-10);
    if (forSomeone && (!receiverName.trim() || !/^[6-9]\d{9}$/.test(receiverDigits))) {
      toast({ title: "Receiver details needed", description: "Enter the name and 10-digit mobile number of the person receiving the order.", variant: "destructive" });
      return;
    }
    // Readable address for people, plus the exact map pin so admins/riders open the right spot
    const receiverPrefix = forSomeone ? `Deliver to: ${receiverName.trim()} (${receiverDigits}) - ` : "";
    // A hand-typed address has no real pin: send the text only, so nobody follows a fake map point.
    const deliveryAddress = savedAddress.manual
      ? receiverPrefix + formatFullAddress(savedAddress)
      : withDeliveryPin(receiverPrefix + formatFullAddress(savedAddress), savedAddress);

    if (!isDeliverable) {
      toast({ title: "Not Deliverable", description: "Sorry, we do not deliver to this location (too far).", variant: "destructive" });
      return;
    }

    // Minimum order check for grocery
    if (isBelowMinOrder) {
      toast({ title: "⚠️ Minimum Order ₹50", description: `Please add ₹${(GROCERY_MIN_ORDER - subtotal).toFixed(2)} more to place a grocery order.`, variant: "destructive" });
      return;
    }

    setIsPlacingOrder(true);

    // 1. Razorpay script load karo
    const scriptLoaded = await loadRazorpayScript();
    if (!scriptLoaded) {
      toast({ title: "Error", description: "Payment gateway failed to load. Please try again.", variant: "destructive" });
      setIsPlacingOrder(false);
      return;
    }

    if (!user) {
      toast({ title: "Error", description: "You must be logged in to place an order.", variant: "destructive" });
      setIsPlacingOrder(false);
      return;
    }

    try {
      // 2. Determine Order Type and Payload
      const isStreetFood = items.some(item => item.itemType === 'street_food');
      const isRestaurant = items.some(item => item.itemType === 'restaurant');

      let endpoint = "/grocery-orders";
      if (isStreetFood) endpoint = "/street-food-orders";
      if (isRestaurant) endpoint = "/restaurant/orders";

      // Compute delivery slot info
      const finalDeliveryMode = deliveryMode;
      let finalScheduledTime = "";
      if (deliveryMode === "scheduled") {
        if (selectedSlot === "custom") {
          if (!customTime) {
            toast({ title: "Time Required", description: "Please enter a custom delivery time.", variant: "destructive" });
            setIsPlacingOrder(false);
            return;
          }
          // Format custom time as readable string
          const [h, m] = customTime.split(':').map(Number);
          const amPm = h >= 12 ? 'PM' : 'AM';
          const displayH = h > 12 ? h - 12 : h === 0 ? 12 : h;
          finalScheduledTime = `${displayH}:${m.toString().padStart(2, '0')} ${amPm}`;
        } else if (selectedSlot) {
          finalScheduledTime = selectedSlot;
        } else {
          toast({ title: "Slot Required", description: "Please select a delivery time slot.", variant: "destructive" });
          setIsPlacingOrder(false);
          return;
        }
      }

      let orderPayload;

      if (isStreetFood || isRestaurant) {
        orderPayload = {
          items: items.map(item => ({
            productId: item.id, // For restaurant, this is menuItemId
            menuItemId: isRestaurant ? item.id : undefined, // Explicitly set menuItemId for restaurant
            quantity: item.quantity,
            price: item.price,
            providerId: item.providerId || "unknown",
            name: item.name
          })),
          totalAmount: total.toFixed(2), // Schema expects totalAmount
          deliveryAddress,
          providerId: items[0]?.providerId || "unknown", // Both restaurant and street food need it at root
          paymentMethod: paymentMethod === "cod" ? "cod" : "online",
          deliveryMode: finalDeliveryMode,
          scheduledDeliveryTime: finalDeliveryMode === "scheduled" ? finalScheduledTime : undefined,
          couponCode: activeCoupon?.code, // The server re-checks it and sets the final total
          useCoins: useCoins || undefined, // 1000 Express Coins for free delivery; checked again on the server
          // runnerId will be assigned by backend
        };
      } else {
        // Grocery Order Payload
        orderPayload = {
          items: items.map(item => ({ 
            productId: item.id, 
            quantity: item.quantity, 
            price: item.price,
            name: item.name,        // NEW: Required so provider can see Combo name
            imageUrl: item.imageUrl // NEW: Support images for combos/products
          })),
          subtotal: subtotal.toFixed(2),
          platformFee: (convenienceFee + pricing.smallOrderFee).toFixed(2), // Stored in the platform_fee column
          deliveryFee: deliveryFee.toFixed(2),
          total: total.toFixed(2),
          deliveryAddress,
          providerId: items[0]?.providerId || null,
          paymentMethod: paymentMethod === "cod" ? "cod" : "online",
          deliveryMode: finalDeliveryMode,
          scheduledDeliveryTime: finalDeliveryMode === "scheduled" ? finalScheduledTime : undefined,
          couponCode: activeCoupon?.code, // The server re-checks it and sets the final total
        };
      }

      // Validate single provider for Grocery (Street food can be multi-vendor? Schema supports it via JSON items having providerId)
      // But for now let's keep the single provider check ONLY for grocery if needed, or remove it if we want multi-vendor grocery too.
      // The user requirement said "Users can add multiple items from a single vendor or multiple vendors to the cart" for Street Food.
      // So we SKIP the single provider check for Street Food.

      if (!isStreetFood) {
        // For Grocery AND Restaurant, we enforce single provider
        const uniqueProviders = new Set(items.map(item => item.providerId).filter(Boolean));
        if (uniqueProviders.size > 1) {
          toast({ title: "Multiple Shops Detected", description: "Please order from one shop/restaurant at a time.", variant: "destructive" });
          setIsPlacingOrder(false);
          return;
        }
      }

      const dbOrderResponse = await api.post(endpoint, orderPayload);
      const dbOrder = await dbOrderResponse.data;
      console.log("DB Order Response:", dbOrder);

      if (!dbOrder || !dbOrder.id) {
        throw new Error("We couldn't confirm your order. Please check My Bookings before trying again.");
      }

      const databaseOrderId = dbOrder.id;

      if (paymentMethod === "cod") {
        toast({
          title: "✅ Order Placed!",
          description: nothingToPay ? "Your free order is placed. Nothing to pay!" : "Your Cash on Delivery order has been successfully placed.",
        });
        // Track Purchase for Meta Ads (COD)
        trackEvent(FacebookStandardEvent.Purchase, {
          content_ids: items.map(item => String(item.id)),
          content_type: 'product',
          num_items: items.reduce((sum, item) => sum + item.quantity, 0),
          value: total,
          currency: 'INR',
        });
        clearCart();
        queryClient.invalidateQueries({ queryKey: COIN_WALLET_KEY }); // the claim-coins popup picks up this order
        queryClient.invalidateQueries({ queryKey: ["/api/customer/active-orders"] }); // live order bar shows at once
        playUiSound("place-order");
        const orderTypeQuery = isStreetFood || isRestaurant ? 'orders' : 'grocery';
        setLocation(`/order-success?type=${orderTypeQuery}&orderId=${databaseOrderId}&payment=${nothingToPay ? "free" : "cod"}`, { replace: true });
        return;
      }

      // 3. Ab Razorpay ka order create karo
      const rzpOrderResponse = await api.post("/payment/create-order", {
        orderId: databaseOrderId,
        orderType: isStreetFood ? 'street_food' : (isRestaurant ? 'restaurant' : 'grocery'),
      });
      const rzpOrder = await rzpOrderResponse.data;

      const paymentOrderType = isStreetFood ? 'street_food' : (isRestaurant ? 'restaurant' : 'grocery');

      // Order is confirmed (or the money is taken and the server is confirming it): finish up.
      const finishPaidOrder = (description: string) => {
        toast({ title: "✅ Order Placed!", description });
        // Track Purchase for Meta Ads (Online Payment)
        trackEvent(FacebookStandardEvent.Purchase, {
          content_ids: items.map(item => String(item.id)),
          content_type: 'product',
          num_items: items.reduce((sum, item) => sum + item.quantity, 0),
          value: total,
          currency: 'INR',
        });
        clearCart();
        queryClient.invalidateQueries({ queryKey: COIN_WALLET_KEY }); // the claim-coins popup picks up this order
        queryClient.invalidateQueries({ queryKey: ["/api/customer/active-orders"] }); // live order bar shows at once
        playUiSound("place-order");
        const orderTypeQuery = isStreetFood || isRestaurant ? 'orders' : 'grocery';
        setLocation(`/order-success?type=${orderTypeQuery}&orderId=${databaseOrderId}&payment=online`, { replace: true }); // Success page par bhejo
      };

      // Asks the server to check with Razorpay directly. true = paid, false = not paid,
      // null = couldn't find out (no network etc.).
      const checkPaidOnServer = async (): Promise<boolean | null> => {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const res = await api.post("/payment/reconcile", { orderId: databaseOrderId, orderType: paymentOrderType });
            return res.data?.status === "paid";
          } catch {
            await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
          }
        }
        return null;
      };

      // 4. Razorpay Popup Options
      const options = {
        key: rzpOrder.razorpayKeyId,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency,
        name: "Shirur Express",
        description: `Order ID: ${databaseOrderId}`,
        order_id: rzpOrder.razorpayOrderId,

        // Yeh function tab call hoga jab payment complete hogi
        handler: async (response: any) => {
          try {
            // 5. Payment ko server par verify karo
            const verificationResponse = await api.post("/payment/verify-signature", {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              database_order_id: databaseOrderId,
              orderType: paymentOrderType,
            });

            if (verificationResponse.data.status === 'success') {
              // 6. Success!
              finishPaidOrder("Your payment was successful.");
              return;
            }
            throw new Error("Payment verification failed");
          } catch (verifyError) {
            // Razorpay said the payment went through, so never tell the customer it failed
            // just because our own confirmation call had a problem. Double-check with the server.
            console.error("Payment verification call failed, re-checking:", verifyError);
            const paid = await checkPaidOnServer();
            if (paid === false) {
              toast({ title: "Payment Not Confirmed", description: "We could not confirm your payment. If money was deducted, please contact support.", variant: "destructive" });
              setIsPlacingOrder(false);
            } else {
              // paid, or we couldn't reach the server — it keeps checking with Razorpay on its own.
              finishPaidOrder(paid ? "Your payment was successful." : "Payment received. We're confirming your order — check My Orders in a minute.");
            }
          }
        },
        prefill: {
          name: user.username,
          email: user.email,
          contact: user.phone,
          ...(paymentMethod === "upi" ? { method: "upi" } : {}),
        },
        notes: {
          address: formatFullAddress(savedAddress),
          databaseOrderId: databaseOrderId,
          paymentPreference: paymentMethod,
        },
        theme: {
          color: paymentMethod === "upi" ? "#059669" : "#3399cc",
        },
        // UPI-first display: Show UPI apps (Intent + QR) as the primary payment option
        config: {
          display: {
            blocks: {
              upi: {
                name: "Pay via UPI (GPay, PhonePe, Paytm, QR)",
                instruments: [
                  { method: "upi" }
                ],
              },
            },
            sequence: ["block.upi"],
            preferences: {
              show_default_blocks: true, // Still show Cards, Netbanking, etc. below UPI
            },
          },
        },
        modal: {
          ondismiss: async (failureReason?: string) => {
            // Cancel the payment_pending order since user dismissed payment. The server first
            // checks with Razorpay — if the money was actually taken, the order is kept.
            try {
              const cancelResponse = await api.post("/payment/cancel-order", {
                orderId: databaseOrderId,
                orderType: paymentOrderType,
              });
              if (cancelResponse.data?.status === "paid") {
                finishPaidOrder("Your payment was successful.");
                return;
              }
            } catch (cancelErr) {
              console.error("Failed to cancel abandoned order:", cancelErr);
            }
            toast({
              title: failureReason ? "Payment Failed" : "Payment Cancelled",
              description: failureReason ? `${failureReason} Your order was not placed.` : "Your order was not placed.",
              variant: "destructive",
            });
            setIsPlacingOrder(false);
          },
        },
      };

      // 7a. Inside the Android app, use native Razorpay Checkout: checkout.js in a
      // WebView can't open UPI apps, so it hides UPI. Older app versions lack this bridge.
      const nativeApp = (window as any).AndroidApp;
      if (nativeApp?.startRazorpayPayment) {
        (window as any).__onNativePaymentResult = (result: any) => {
          delete (window as any).__onNativePaymentResult;
          if (result?.status === "success") {
            options.handler(result);
          } else {
            options.modal.ondismiss(result?.status === "error" ? result.description : undefined);
          }
        };
        nativeApp.startRazorpayPayment(JSON.stringify(options));
        return;
      }

      // 7b. Razorpay Popup Kholo. Inside the iPhone app, ask checkout.js to list the
      // installed UPI apps (GPay, PhonePe…); UPIPlugin.swift opens them when tapped.
      // Older iPhone builds without that plugin keep the default (UPI ID / QR).
      const iosUpiIntent = Capacitor.getPlatform() === "ios" && Capacitor.isPluginAvailable("UPIPlugin");
      const paymentObject = new (window as any).Razorpay(iosUpiIntent ? { ...options, webview_intent: true } : options);
      paymentObject.open();

    } catch (error: any) {
      console.error("Order placement error:", error);
      if (error.response?.data?.code === "FOOD_PAUSED") {
        setFoodPauseMessage(error.response.data.message);
        setIsPlacingOrder(false);
        return;
      }
      if (error.response?.data?.code === "COUPON_INVALID") {
        // The coupon stopped working (used up, expired…). Drop it so the customer sees the real total.
        removeCoupon();
        setCouponError(error.response.data.message);
        toast({
          title: "Coupon removed",
          description: `${error.response.data.message} Please check the new total and place your order again.`,
          variant: "destructive",
        });
        setIsPlacingOrder(false);
        return;
      }
      if (error.response?.data?.code === "COINS_INVALID") {
        setUseCoinsWanted(false);
        queryClient.invalidateQueries({ queryKey: COIN_WALLET_KEY });
        toast({
          title: "Coins not used",
          description: `${error.response.data.message} Please check the new total and place your order again.`,
          variant: "destructive",
        });
        setIsPlacingOrder(false);
        return;
      }
      const errorMessage = error.response?.data?.message || error.message || "Could not create order. Please try again.";
      toast({
        title: "Order Failed",
        description: errorMessage,
        variant: "destructive",
      });
      setIsPlacingOrder(false);
    }
  };


  const visibleOffers = couponOffers.filter((o) => o.code !== appliedCoupon?.code);
  const payDisabled = items.length === 0 || isPlacingOrder || isBelowMinOrder || servicesClosed || gmartClosed || !isDeliverable || !userLocation || (paymentMethod === "cod" && !codConfirmed && !nothingToPay);
  const payLabel = isPlacingOrder
    ? (paymentMethod === "cod" ? "Placing your order…" : "Opening payment…")
    : isBelowMinOrder ? `Add ₹${(GROCERY_MIN_ORDER - subtotal).toFixed(0)} more`
    : servicesClosed ? "Services Closed"
    : gmartClosed ? "G-Mart is closed"
    : !isDeliverable ? "Not Deliverable"
    : !userLocation ? "Select Address to Pay"
    : nothingToPay ? "Place FREE Order 🎉"
    : paymentMethod === "cod" && !codConfirmed ? "Tick the COD box above"
    : paymentMethod === "cod" ? "Place COD Order"
    : paymentMethod === "upi" ? "⚡ Pay via UPI"
    : "Pay Securely";
  const payOptions = [
    { value: "upi" as const, label: "UPI", icon: "⚡" },
    { value: "online" as const, label: "Card", icon: "💳" },
    { value: "cod" as const, label: "Cash", icon: "💵" },
  ];

  const shopName: string | undefined = provider?.businessName;
  const payReady = !payDisabled;

  // "The counter": a branded hero (shop, address, time), one receipt (items, bill),
  // offers, payment and a big pay button. Everything fits one phone screen.
  return (
    <div
      className="-mb-16 flex min-h-[100dvh] flex-col bg-slate-100 pb-[calc(var(--pay-bar-h,9.5rem)+0.75rem)] dark:bg-slate-950 md:mb-0 md:min-h-screen lg:pb-10"
      style={{ "--pay-bar-h": payBarHeight ? `${payBarHeight}px` : undefined } as React.CSSProperties}
    >
      {/* Hero */}
      <div className="relative overflow-hidden rounded-b-[28px] bg-gradient-to-br from-emerald-700 via-green-600 to-emerald-500 pb-9 pt-[max(0.5rem,env(safe-area-inset-top))] text-white shadow-lg short:pb-7">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10" />
        <div aria-hidden className="pointer-events-none absolute -left-8 bottom-0 h-24 w-24 rounded-full bg-yellow-300/20 blur-xl" />
        <div className="relative mx-auto w-full max-w-lg px-4">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-white/15"
              onClick={() => (window.history.length > 1 ? window.history.back() : setLocation("/"))}
              data-testid="button-back"
              disabled={isPlacingOrder}
              aria-label="Back"
            >
              <ArrowLeft className="h-6 w-6" />
            </button>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/75">Checkout</p>
              <h1 className="truncate text-xl font-extrabold">{shopName ?? "Your order"}</h1>
            </div>
            {items.length > 0 && (
              <Link
                href={menuPathForCart(items)}
                className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-white px-3.5 text-sm font-bold text-green-700 shadow-sm active:scale-95"
                data-testid="link-add-items"
              >
                <Plus className="h-4 w-4" /> Add items
              </Link>
            )}
          </div>

          {/* Address + time, on frosted glass */}
          <div className="mt-3 rounded-2xl bg-white/15 p-3 ring-1 ring-white/25 backdrop-blur-sm short:mt-1.5 short:p-2.5">
            {savedAddress ? (
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20"><MapPin className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-bold">{savedAddress.label} · {shortAddress(savedAddress)}</p>
                  {deliveryEstimate && !savedAddress.manual && (
                    <p className="truncate text-xs font-medium text-white/85">{formatDistance(deliveryEstimate.distanceKm)} away</p>
                  )}
                </div>
                <button type="button" className="shrink-0 rounded-full bg-white/20 px-3 py-1.5 text-xs font-bold hover:bg-white/30" onClick={() => { setAddressChangeTapped(true); openAddressSheet(); }}>
                  Change
                </button>
              </div>
            ) : (
              <button type="button" className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white text-sm font-bold text-green-700" onClick={() => openAddressSheet()}>
                <MapPin className="h-4 w-4" /> Select delivery address
              </button>
            )}

            {/* Order for someone else (parents, friends): who receives it and their number */}
            {addressChangeTapped && (<>
            <button
              type="button"
              onClick={() => setForSomeone((v) => !v)}
              className="mt-2 flex w-full items-center gap-2 rounded-xl px-1 py-1 text-left text-[13px] font-bold"
              aria-pressed={forSomeone}
            >
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${forSomeone ? "border-white bg-white text-green-700" : "border-white/70"}`}>
                {forSomeone && <CheckCircle2 className="h-3.5 w-3.5" />}
              </span>
              <Gift className="h-4 w-4 shrink-0" /> Ordering for someone else?
            </button>
            {forSomeone && (
              <div className="mt-1.5 space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    value={receiverName}
                    onChange={(e) => setReceiverName(e.target.value)}
                    placeholder={`e.g. ${RECEIVER_EXAMPLES[exampleIndex]}`}
                    autoComplete="off"
                    className="h-9 min-w-0 rounded-lg bg-white px-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                  />
                  <input
                    value={receiverPhone}
                    onChange={(e) => setReceiverPhone(e.target.value)}
                    placeholder="Their mobile no."
                    inputMode="numeric"
                    maxLength={14}
                    autoComplete="off"
                    className="h-9 min-w-0 rounded-lg bg-white px-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </div>
                <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {RECEIVER_EXAMPLES.map((who) => (
                    <button
                      key={who}
                      type="button"
                      onClick={() => setReceiverName(who)}
                      className={`h-7 shrink-0 rounded-full px-3 text-xs font-bold transition-colors ${receiverName === who ? "bg-white text-green-700" : "bg-white/20 text-white"}`}
                    >
                      {who}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => openAddressSheet({ step: "choose", forName: receiverName.trim() || "them" })}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-white text-sm font-bold text-green-700 active:scale-[0.98]"
                >
                  <MapPin className="h-4 w-4" /> Choose {receiverName.trim() ? `${receiverName.trim()}'s` : "their"} address
                </button>
                <p className="text-[11px] font-medium text-white/85">The rider will call them on arrival.</p>
              </div>
            )}
            </>)}

            <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-full bg-black/15 p-1 short:mt-2">
              <button
                type="button"
                className={`flex h-8 items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-colors ${deliveryMode === "now" ? "bg-white text-green-700 shadow" : "text-white/90"}`}
                onClick={() => { setDeliveryMode("now"); setSelectedSlot(""); setCustomTime(""); }}
              >
                <Zap className="h-4 w-4" /> {deliveryEstimate ? `Now · ~${deliveryEstimate.minutes} min` : "Deliver now"}
              </button>
              <button
                type="button"
                className={`flex h-8 items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-colors ${deliveryMode === "scheduled" ? "bg-white text-amber-700 shadow" : "text-white/90"}`}
                onClick={() => setDeliveryMode("scheduled")}
              >
                <CalendarClock className="h-4 w-4" /> Schedule
              </button>
            </div>

            {deliveryMode === "scheduled" && (
              <div className="mt-2 space-y-2">
                <div className="grid grid-cols-3 gap-1.5">
                  {timeSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className={`h-8 rounded-lg text-xs font-bold ${selectedSlot === slot ? "bg-white text-amber-700" : "bg-white/15 text-white"}`}
                      onClick={() => { setSelectedSlot(slot); setCustomTime(""); }}
                    >
                      {slot}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`h-8 rounded-lg text-xs font-bold ${selectedSlot === "custom" ? "bg-white text-purple-700" : "bg-white/15 text-white"}`}
                    onClick={() => setSelectedSlot("custom")}
                  >
                    ✏️ Custom
                  </button>
                </div>
                {selectedSlot === "custom" && (
                  <input
                    type="time"
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                    aria-label="Preferred delivery time"
                    className="w-full rounded-lg border-0 bg-white px-3 py-1.5 text-sm text-slate-900"
                  />
                )}
                {timeSlots.length === 0 && selectedSlot !== "custom" && (
                  <p className="text-xs font-semibold text-yellow-100">No slots left today. Use "Custom" or "Now".</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="relative z-10 mx-auto -mt-6 flex w-full max-w-lg flex-1 flex-col px-4">
        <CurrentLocationPrompt />

        {/* --- FOOD PAUSED (technical update) POPUP --- */}
        <Dialog open={!!foodPauseMessage} onOpenChange={(open) => !open && setFoodPauseMessage(null)}>
          <DialogContent className="max-w-sm rounded-2xl">
            <DialogHeader>
              <div className="mx-auto w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center mb-2">
                <Clock className="h-6 w-6 text-amber-600" />
              </div>
              <DialogTitle className="text-center">Food Ordering Paused</DialogTitle>
              <DialogDescription className="text-center">{foodPauseMessage}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button className="w-full" onClick={() => setFoodPauseMessage(null)}>OK, I'll order after 3 PM</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {foodPaused && (
          <div className="mb-2 flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-2.5 shadow dark:border-amber-700 dark:bg-amber-950">
            <Clock className="h-5 w-5 shrink-0 text-amber-600" />
            <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">Food ordering paused till 3 PM (technical update).</p>
          </div>
        )}

        {/* --- SERVICES CLOSED BANNER --- */}
        {servicesClosed && (
          <div className="mb-2 flex items-center gap-3 rounded-2xl border border-red-300 bg-red-50 p-2.5 shadow dark:border-red-700 dark:bg-red-950">
            <Ban className="h-5 w-5 shrink-0 text-red-500" />
            <p className="text-sm font-semibold text-red-700 dark:text-red-400">Services are closed right now. Please try again during business hours.</p>
          </div>
        )}

        {gmartClosed && !servicesClosed && (
          <div className="mb-2 flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-2.5 shadow dark:border-amber-700 dark:bg-amber-950">
            <Clock className="h-5 w-5 shrink-0 text-amber-600" />
            <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">
              {platformStatus?.gmartMaintenance ? `${GMART_MAINTENANCE_TEXT} Your cart is saved.` : <>G-Mart is closed now. {platformStatus?.gmartWithinHours === false ? `Open every day from ${GMART_HOURS_TEXT}. Your cart is saved.` : "Please try again later."}</>}
            </p>
          </div>
        )}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-1 flex-col justify-between gap-3 short:gap-2">
            {/* Receipt: items, nudge, bill */}
            <div className="overflow-hidden rounded-3xl bg-card shadow-xl shadow-slate-900/5 ring-1 ring-black/5">
              <div className="px-4 pt-3.5 short:pt-2.5">
                <div className="divide-y divide-dashed">
                  {items.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 py-2.5 first:pt-0 short:py-1">
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover short:h-9 short:w-9" />
                      ) : (
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-xl short:h-9 short:w-9 dark:bg-green-950/40">🍽️</span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold">{item.name}</p>
                        <p className="text-sm font-bold text-muted-foreground">₹{(item.price * item.quantity).toFixed(0)}</p>
                      </div>
                      <div className="flex shrink-0 items-center rounded-full bg-green-600 text-white shadow-sm shadow-green-600/30">
                        <button
                          type="button" className="flex h-8 w-8 items-center justify-center rounded-full active:bg-green-700"
                          onClick={() => (item.quantity <= 1 ? removeItem(item.id) : updateQuantity(item.id, -1))}
                          aria-label={item.quantity <= 1 ? "Remove item" : "Decrease quantity"}
                          disabled={isPlacingOrder}
                        >
                          {item.quantity <= 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-4 w-4" />}
                        </button>
                        <span className="w-5 text-center text-[15px] font-extrabold tabular-nums">{item.quantity}</span>
                        <button
                          type="button" className="flex h-8 w-8 items-center justify-center rounded-full active:bg-green-700"
                          onClick={() => updateQuantity(item.id, 1)}
                          aria-label="Increase quantity"
                          disabled={isPlacingOrder}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <SmallOrderFeeNudge subtotal={subtotal} items={items} className="mt-2" />
              </div>

              {/* Ticket perforation */}
              <div className="relative my-3 h-0 border-t-2 border-dashed border-slate-200 short:my-2 dark:border-slate-800" aria-hidden>
                <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-slate-100 dark:bg-slate-950" />
                <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-slate-100 dark:bg-slate-950" />
              </div>

              <div className="space-y-1 px-4 pb-3.5 text-sm short:space-y-0.5 short:pb-2.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Item total</span>
                  <span className="font-medium">₹{subtotal.toFixed(0)}</span>
                </div>
                {pricing.gst > 0 && (
                  <div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">GST {gstPercent}% <span className="text-xs">({provider?.businessName})</span></span>
                      <span className="font-medium">₹{pricing.gst.toFixed(2)}</span>
                    </div>
                    <p className="text-[11px] leading-snug text-amber-700 dark:text-amber-400">ℹ️ Only {provider?.businessName} charges GST. Other restaurants on Shirur Express don't.</p>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Delivery fee{distanceInMeters !== null && !savedAddress?.manual && <span className="ml-1 text-xs">({distanceInKm.toFixed(1)} km)</span>}
                  </span>
                  {pricing.deliveryDiscount > 0 ? (
                    <span>
                      <span className="mr-1.5 text-muted-foreground line-through">₹{deliveryFee.toFixed(0)}</span>
                      <span className="font-bold text-green-600">{useCoins ? "FREE 🪙" : "FREE 🎉"}</span>
                    </span>
                  ) : (
                    <span className="font-medium">₹{deliveryFee.toFixed(0)}</span>
                  )}
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Convenience fee</span>
                  {convenienceFee > 0 ? (
                    <span className="font-medium">₹{convenienceFee.toFixed(0)}</span>
                  ) : (
                    <span>
                      <span className="mr-1.5 text-muted-foreground line-through">₹{CONVENIENCE_FEE}</span>
                      <span className="font-bold text-green-600">FREE 🎉</span>
                    </span>
                  )}
                </div>
                {pricing.smallOrderFee > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Small order fee <span className="text-xs">(below ₹{SMALL_ORDER_FREE_FROM})</span></span>
                    <span className="font-medium">₹{pricing.smallOrderFee.toFixed(0)}</span>
                  </div>
                )}
                {activeCoupon && pricing.itemDiscount > 0 && (
                  <div className="flex justify-between font-semibold text-green-700 dark:text-green-400">
                    <span>Coupon ({activeCoupon.code})</span>
                    <span>−₹{pricing.itemDiscount.toFixed(0)}</span>
                  </div>
                )}
                {pricing.discount > 0 && (
                  <p className="pt-1 text-center text-xs font-bold text-green-700 dark:text-green-400">🎉 You're saving ₹{pricing.discount.toFixed(0)} on this order</p>
                )}
                {isBelowMinOrder && (
                  <Alert variant="destructive" className="mt-2 py-2">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle className="text-sm">Minimum Order ₹{GROCERY_MIN_ORDER}</AlertTitle>
                    <AlertDescription className="text-xs">
                      Add ₹{(GROCERY_MIN_ORDER - subtotal).toFixed(0)} more to place your grocery order.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
              {hasFoodItems && user && coinWallet && (
                <div className="border-t border-amber-200/70 dark:border-amber-900/60">
                  <CoinCheckoutCard
                    chip
                    balance={coinBalance}
                    earn={coinsToEarn}
                    useCoins={useCoins}
                    onUseCoinsChange={setUseCoinsWanted}
                    deliveryFee={deliveryFee}
                    deliveryAlreadyFree={deliveryFreeByCoupon}
                    disabled={isPlacingOrder}
                  />
                </div>
              )}
            </div>

            {/* Offers: coupon ticket */}
            <div>
              <div className="rounded-2xl border-2 border-dashed border-green-500/60 bg-green-50 px-3 py-2.5 short:py-2 dark:bg-green-950/30">
                {appliedCoupon ? (
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-sm">
                      <CheckCircle2 className={`mr-1 inline h-4 w-4 align-[-3px] ${activeCoupon ? "text-green-600" : "text-amber-600"}`} />
                      <b className="font-mono">{appliedCoupon.code}</b>{" "}
                      {activeCoupon
                        ? <span className="font-semibold text-green-700 dark:text-green-400">saves ₹{pricing.discount.toFixed(0)}</span>
                        : <span className="text-amber-700 dark:text-amber-400">add ₹{couponNeedsMore.toFixed(0)} more</span>}
                    </p>
                    <button type="button" className="flex shrink-0 items-center text-xs font-bold text-destructive" onClick={removeCoupon} disabled={isPlacingOrder}>
                      <X className="mr-0.5 h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                ) : !couponOpen ? (
                  <button type="button" className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setCouponOpen(true)} data-testid="button-open-coupon">
                    <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-bold text-green-800 dark:text-green-300"><Tag className="h-4 w-4 shrink-0" /> Coupons</span>
                    <span className="whitespace-nowrap rounded-full bg-green-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
                      {visibleOffers.length > 0 ? `${visibleOffers.length} offer${visibleOffers.length > 1 ? "s" : ""}` : "Apply"}
                    </span>
                  </button>
                ) : (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <Input
                        value={couponInput}
                        onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponError(null); }}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCoupon(couponInput); } }}
                        placeholder="Enter coupon code"
                        className="h-9 bg-white font-mono uppercase dark:bg-slate-900"
                        autoCapitalize="characters"
                        autoComplete="off"
                        maxLength={30}
                        disabled={isApplyingCoupon || isPlacingOrder}
                        data-testid="input-coupon"
                      />
                      <Button
                        type="button"
                        className="h-9 bg-green-600 hover:bg-green-700"
                        onClick={() => applyCoupon(couponInput)}
                        disabled={!couponInput.trim() || isApplyingCoupon || isPlacingOrder}
                        data-testid="button-apply-coupon"
                      >
                        {isApplyingCoupon ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
                      </Button>
                    </div>
                    {visibleOffers.map((offer) => {
                      const needs = Math.max(0, offer.minOrderAmount - subtotal);
                      const saving = needs === 0 ? priceOrder(subtotal, offer, orderDeliveryFee).discount : 0;
                      return (
                        <div key={offer.code} className="flex items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-1.5 dark:bg-slate-900">
                          <div className="min-w-0">
                            <p className="truncate text-xs"><b className="font-mono">{offer.code}</b> · {offer.description}</p>
                            {needs > 0 ? (
                              <p className="text-[11px] text-amber-700 dark:text-amber-400">Add ₹{needs.toFixed(0)} more to unlock</p>
                            ) : saving > 0 ? (
                              <p className="text-[11px] font-medium text-green-700 dark:text-green-400">Save ₹{saving.toFixed(0)}</p>
                            ) : null}
                          </div>
                          <Button
                            type="button" size="sm" variant="outline"
                            className="h-7 shrink-0 border-green-600 px-2.5 text-xs text-green-700 dark:text-green-400"
                            disabled={needs > 0 || isApplyingCoupon || isPlacingOrder}
                            onClick={() => applyCoupon(offer.code)}
                          >
                            Apply
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {couponError && (
                  <p className="mt-1 flex items-start gap-1 text-xs text-destructive">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {couponError}
                  </p>
                )}
              </div>

            </div>

            {/* Shirur Express's own services: always shown, the page scrolls above the fixed pay bar */}
            {items.length > 0 && <CheckoutPromo />}

            {/* Pay bar: fixed at the bottom on phones, in place on big screens */}
            <div ref={payBarRef} className="fixed inset-x-0 bottom-0 z-40 rounded-t-3xl bg-card px-4 pt-2.5 shadow-[0_-8px_30px_rgba(15,23,42,0.12)] pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:static lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none">
              {/* Payment method: in the fixed bar so it is always on screen, however long the cart */}
              <div className={`mx-auto mb-2 w-full max-w-lg ${nothingToPay ? "hidden" : ""}`}>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Payment method">
                {payOptions.map((option) => {
                  const on = paymentMethod === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPaymentMethod(option.value)}
                      className={`relative flex h-11 items-center justify-center gap-1.5 rounded-2xl text-[15px] font-extrabold transition-all short:h-10 ${
                        on
                          ? "bg-slate-900 text-white shadow-lg shadow-slate-900/20 dark:bg-white dark:text-slate-900"
                          : "bg-card text-foreground ring-1 ring-black/10 dark:ring-white/10"
                      }`}
                      data-testid={`pay-${option.value}`}
                    >
                      <span className="text-lg leading-none">{option.icon}</span> {option.label}
                      {on && <CheckCircle2 className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-white text-green-600" />}
                    </button>
                  );
                })}
              </div>

              {paymentMethod === "upi" && isOutdatedApp && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2 dark:border-amber-800 dark:bg-amber-950/30">
                  <p className="text-xs font-medium text-amber-900 dark:text-amber-200">Update the app to pay with UPI, or choose Card / Cash.</p>
                  <a href={PLAY_STORE_URL} onClick={(e) => e.stopPropagation()} className="shrink-0 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700">
                    Update
                  </a>
                </div>
              )}

              {paymentMethod === "cod" && (
                <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-xl bg-orange-50 px-3 py-2 dark:bg-orange-950/30">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 rounded border-gray-300"
                    checked={codConfirmed}
                    onChange={(e) => setCodConfirmed(e.target.checked)}
                    data-testid="checkbox-cod-confirm"
                  />
                  <span className="text-sm font-medium text-orange-900 dark:text-orange-200">I'll pay cash when the order arrives</span>
                </label>
              )}
            </div>

              <button
                type="submit"
                className={`mx-auto flex h-12 w-full max-w-lg items-center justify-between rounded-xl px-4 text-white transition-all active:scale-[0.98] short:h-11 ${
                  payReady
                    ? "bg-gradient-to-r from-green-600 via-emerald-600 to-green-500 shadow-lg shadow-green-600/40"
                    : "bg-slate-400 dark:bg-slate-700"
                }`}
                disabled={payDisabled}
                data-testid="button-place-order"
              >
                <span className="text-left leading-tight">
                  <span className="block text-lg font-extrabold tabular-nums">₹{total.toFixed(0)}</span>
                  <span className="block text-[9px] font-bold uppercase tracking-wider text-white/80">Total</span>
                </span>
                <span className="flex items-center gap-1 text-base font-bold">
                  {isPlacingOrder && <Loader2 className="h-4 w-4 animate-spin" />}
                  {payLabel}
                  {payReady && <ChevronRight className="h-4 w-4" />}
                </span>
              </button>
            </div>
          </form>
        </Form>
      </div>
    </div>
  );
}
