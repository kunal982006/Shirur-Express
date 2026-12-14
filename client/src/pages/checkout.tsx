import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { useCartStore } from "@/hooks/use-cart-store";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, ShoppingCart, Minus, Plus, Trash2, Loader2, MapPin, AlertCircle, Ban, Clock, CalendarClock, Zap, Tag, X, CheckCircle2 } from "lucide-react";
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
import { priceOrder, normalizeCouponCode, smallOrderFeeNextStep, type CouponRules } from "@shared/coupons";
import { COINS_FOR_FREE_DELIVERY, coinsEarnedFor, redeemCoinsForDelivery } from "@shared/coins";
import { COIN_WALLET_KEY, useCoinWallet } from "@/hooks/use-coins";
import CoinCheckoutCard from "@/components/coins/CoinCheckoutCard";
// --- IMPORTS KHATAM ---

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
  const [paymentMethod, setPaymentMethod] = useState<"upi" | "online" | "cod">("upi");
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
  const { data: platformStatus } = useQuery<{ servicesEnabled: boolean; foodPause?: { active: boolean; message: string } }>({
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
  const couponPricing = priceOrder(subtotal, activeCoupon);

  // --- EXPRESS COINS (restaurant & street food only) ---
  const { data: coinWallet } = useCoinWallet();
  const coinBalance = coinWallet?.balance ?? 0;
  const [useCoinsWanted, setUseCoinsWanted] = useState(false);
  const deliveryFreeByCoupon = couponPricing.deliveryDiscount >= couponPricing.deliveryFee;
  const useCoins = hasFoodItems && useCoinsWanted && !deliveryFreeByCoupon && coinBalance >= COINS_FOR_FREE_DELIVERY;
  const pricing = useCoins ? redeemCoinsForDelivery(couponPricing) : couponPricing;
  const coinsToEarn = hasFoodItems ? coinsEarnedFor(pricing) : 0;
  const convenienceFee = pricing.convenienceFee; // Flat convenience fee on every order
  const smallOrderStep = smallOrderFeeNextStep(subtotal);


  // Determine Delivery Fee directly based on item type
  const isGrocery = items.some(item => item.itemType === 'grocery');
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
    // Readable address for people, plus the exact map pin so admins/riders open the right spot
    const deliveryAddress = withDeliveryPin(formatFullAddress(savedAddress), savedAddress);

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
          description: "Your Cash on Delivery order has been successfully placed.",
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
        const orderTypeQuery = isStreetFood || isRestaurant ? 'orders' : 'grocery';
        setLocation(`/order-success?type=${orderTypeQuery}&orderId=${databaseOrderId}&payment=cod`, { replace: true });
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

      // 7b. Razorpay Popup Kholo
      const paymentObject = new (window as any).Razorpay(options);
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


  return (
    <div className="min-h-screen bg-background pt-4 pb-20">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Back Button */}
        <Button
          variant="ghost"
          className="mb-2 flex items-center space-x-2 h-8"
          onClick={() => (window.history.length > 1 ? window.history.back() : setLocation("/"))}
          data-testid="button-back"
          disabled={isPlacingOrder}
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Add more items</span>
        </Button>

        <h1 className="text-2xl font-bold mb-3">Checkout</h1>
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
          <div className="mb-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-700 p-3 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center shrink-0">
              <Clock className="h-6 w-6 text-amber-600" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-amber-700 dark:text-amber-400">Food Ordering Paused till 3 PM</h3>
              <p className="text-sm text-amber-700 dark:text-amber-400/80">We are doing a technical update. Food orders will open again at 3:00 PM today.</p>
            </div>
          </div>
        )}

        {/* --- SERVICES CLOSED BANNER --- */}
        {servicesClosed && (
          <div className="mb-3 rounded-xl bg-red-50 dark:bg-red-950/40 border-2 border-red-300 dark:border-red-700 p-3 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/50 flex items-center justify-center shrink-0">
              <Ban className="h-6 w-6 text-red-500" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-red-700 dark:text-red-400">Services Currently Closed</h3>
              <p className="text-sm text-red-600 dark:text-red-400/80">We are not accepting new orders right now. Please try again during business hours.</p>
            </div>
          </div>
        )}

        {/* --- YEH POORA FORM ME WRAP KIYA HAI --- */}
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

              {/* Left Column: Address + Cart */}
              <div>
                {/* Location Status Card */}
                <Card className="mb-3">
                  <CardHeader className="p-3 pb-1">
                    <CardTitle className="flex items-center space-x-2 text-lg">
                      <MapPin className="h-5 w-5" />
                      <span>Delivery Location</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 p-3 pt-0">
                    {savedAddress ? (
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold">{savedAddress.label} · {shortAddress(savedAddress)}</p>
                          <p className="text-sm text-muted-foreground line-clamp-2">{formatFullAddress(savedAddress)}</p>
                          {deliveryEstimate && (
                            <p className="mt-1 flex items-center gap-1 text-sm font-medium text-green-700">
                              <Clock className="h-3.5 w-3.5" />
                              Delivery in ~{deliveryEstimate.minutes} mins · {formatDistance(deliveryEstimate.distanceKm)} away
                            </p>
                          )}
                        </div>
                        <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => openAddressSheet()}>
                          Change
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-col items-start gap-2">
                        <p className="text-sm text-muted-foreground">Select where we should deliver your order.</p>
                        <Button type="button" variant="secondary" onClick={() => openAddressSheet()}>
                          <MapPin className="mr-2 h-4 w-4" />
                          Select Delivery Address
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Delivery Time Slot Card */}
                <Card className="mb-3">
                  <CardHeader className="p-3 pb-1">
                    <CardTitle className="flex items-center space-x-2 text-lg">
                      <Clock className="h-5 w-5" />
                      <span>Delivery Time</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 p-3 pt-0">
                    {/* Mode Toggle */}
                    <div className="flex gap-2 p-1 bg-muted rounded-lg">
                      <Button
                        type="button"
                        variant={deliveryMode === "now" ? "default" : "ghost"}
                        size="sm"
                        className={`flex-1 ${deliveryMode === "now" ? "bg-green-600 hover:bg-green-700 text-white" : ""}`}
                        onClick={() => {
                          setDeliveryMode("now");
                          setSelectedSlot("");
                          setCustomTime("");
                        }}
                      >
                        <Zap className="mr-2 h-4 w-4" />
                        Order Now
                      </Button>
                      <Button
                        type="button"
                        variant={deliveryMode === "scheduled" ? "default" : "ghost"}
                        size="sm"
                        className={`flex-1 ${deliveryMode === "scheduled" ? "bg-amber-600 hover:bg-amber-700 text-white" : ""}`}
                        onClick={() => setDeliveryMode("scheduled")}
                      >
                        <CalendarClock className="mr-2 h-4 w-4" />
                        Schedule Delivery
                      </Button>
                    </div>

                    {/* Order Now Info */}
                    {deliveryMode === "now" && (
                      <div className="p-3 bg-green-50 dark:bg-green-950/30 rounded-lg border border-green-200 dark:border-green-800">
                        <p className="text-sm text-green-700 dark:text-green-300 flex items-center gap-2">
                          <Zap className="h-4 w-4" />
                          <strong>Deliver ASAP</strong>
                        </p>
                        <p className="text-xs text-green-600 dark:text-green-400 mt-1">
                          Your order will be prepared and delivered as soon as possible.
                        </p>
                      </div>
                    )}

                    {/* Schedule Delivery Options */}
                    {deliveryMode === "scheduled" && (
                      <div className="space-y-3">
                        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-lg border border-amber-200 dark:border-amber-800">
                          <p className="text-sm text-amber-700 dark:text-amber-300 flex items-center gap-2">
                            <CalendarClock className="h-4 w-4" />
                            <strong>Choose your delivery time</strong>
                          </p>
                          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                            Select a time slot when you'd like your order delivered.
                          </p>
                        </div>

                        {/* Time Slot Buttons */}
                        <div className="grid grid-cols-3 gap-2">
                          {timeSlots.map((slot) => (
                            <Button
                              key={slot}
                              type="button"
                              variant={selectedSlot === slot ? "default" : "outline"}
                              size="sm"
                              className={`text-sm ${selectedSlot === slot ? "bg-amber-600 hover:bg-amber-700 text-white border-amber-600" : ""}`}
                              onClick={() => {
                                setSelectedSlot(slot);
                                setCustomTime("");
                              }}
                            >
                              <Clock className="mr-1 h-3 w-3" />
                              {slot}
                            </Button>
                          ))}
                          <Button
                            type="button"
                            variant={selectedSlot === "custom" ? "default" : "outline"}
                            size="sm"
                            className={`text-sm ${selectedSlot === "custom" ? "bg-purple-600 hover:bg-purple-700 text-white border-purple-600" : ""}`}
                            onClick={() => setSelectedSlot("custom")}
                          >
                            ✏️ Custom
                          </Button>
                        </div>

                        {/* Custom Time Input */}
                        {selectedSlot === "custom" && (
                          <div className="p-3 bg-purple-50 dark:bg-purple-950/30 rounded-lg border border-purple-200 dark:border-purple-800">
                            <label className="text-sm font-medium text-purple-700 dark:text-purple-300 block mb-2">
                              Enter your preferred time:
                            </label>
                            <input
                              type="time"
                              value={customTime}
                              onChange={(e) => setCustomTime(e.target.value)}
                              className="w-full px-3 py-2 rounded-md border border-purple-300 dark:border-purple-700 bg-white dark:bg-purple-950/50 text-sm"
                            />
                          </div>
                        )}

                        {timeSlots.length === 0 && selectedSlot !== "custom" && (
                          <div className="p-3 bg-red-50 dark:bg-red-950/30 rounded-lg border border-red-200 dark:border-red-800">
                            <p className="text-sm text-red-600 dark:text-red-400">
                              No slots available for today. Please use "Custom" to set your preferred time or choose "Order Now".
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="mb-3">
                  <CardHeader className="p-3 pb-1">
                    <CardTitle className="flex items-center space-x-2 text-lg">
                      <ShoppingCart className="h-5 w-5" />
                      <span>Your Cart Items</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 p-3 pt-0">
                    {/* Items List */}
                    <div className="space-y-2">
                      {items.map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-2 p-3 border rounded-lg">
                          <div className="flex min-w-0 items-center space-x-3">
                            {item.imageUrl && (
                              <img loading="lazy" decoding="async"
                                src={item.imageUrl}
                                alt=""
                                className="w-10 h-10 shrink-0 rounded object-cover"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="font-medium line-clamp-2">{item.name}</p>
                              <p className="text-sm text-muted-foreground">₹{item.price.toFixed(2)} / item</p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center space-x-2">
                            <Button
                              variant="outline" size="icon" className="h-7 w-7"
                              onClick={() => updateQuantity(item.id, -1)}
                              disabled={item.quantity <= 1 || isPlacingOrder}
                              aria-label="Decrease quantity" type="button"
                            > <Minus className="h-4 w-4" /> </Button>

                            <Badge variant="secondary" className="h-7 w-7 flex items-center justify-center">
                              {item.quantity}
                            </Badge>

                            <Button
                              variant="outline" size="icon" className="h-7 w-7"
                              onClick={() => updateQuantity(item.id, 1)}
                              aria-label="Increase quantity" type="button"
                              disabled={isPlacingOrder}
                            > <Plus className="h-4 w-4" /> </Button>

                            <Button
                              variant="ghost" size="icon"
                              onClick={() => removeItem(item.id)}
                              aria-label="Remove item" type="button"
                              className="ml-2 text-destructive"
                              disabled={isPlacingOrder}
                            > <Trash2 className="h-5 w-5" /> </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Right Column: Price Summary & Pay Button */}
              <div>
                <Card className="mb-3 border-emerald-500/30">
                  <CardHeader className="p-3 pb-2">
                    <CardTitle className="text-lg flex items-center justify-between">
                      <span>Payment Method</span>
                      <Badge variant="outline" className="text-xs bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 font-normal">
                        🔒 100% Secure
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-3 pt-0 space-y-2">
                    {/* UPI Option */}
                    <div
                      onClick={() => setPaymentMethod("upi")}
                      className={`p-3 rounded-lg border-2 cursor-pointer transition-all ${
                        paymentMethod === "upi"
                          ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 shadow-sm"
                          : "border-gray-200 dark:border-gray-800 hover:border-emerald-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${paymentMethod === "upi" ? "border-emerald-600 bg-emerald-600" : "border-gray-400"}`}>
                            {paymentMethod === "upi" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-sm">⚡ Pay via UPI</span>
                              <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] px-1.5 py-0 h-4">
                                Recommended
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Google Pay, PhonePe, Paytm, CRED & UPI QR
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-white dark:bg-gray-800 border text-blue-600">GPay</span>
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-white dark:bg-gray-800 border text-purple-600">PhonePe</span>
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-white dark:bg-gray-800 border text-sky-600">Paytm</span>
                        </div>
                      </div>
                    </div>

                    {paymentMethod === "upi" && isOutdatedApp && (
                      <div className="bg-amber-50 dark:bg-amber-950/30 p-3 rounded-lg border border-amber-300 dark:border-amber-800 space-y-2">
                        <p className="text-sm text-amber-900 dark:text-amber-200 font-medium flex items-start gap-2">
                          <AlertCircle className="h-5 w-5 shrink-0" />
                          For UPI payment, please update the app. Update Shirur Express from the Play Store to pay with Google Pay, PhonePe or Paytm.
                        </p>
                        <p className="text-xs text-amber-800 dark:text-amber-300 pl-7">
                          UPI साठी कृपया ॲप अपडेट करा. Or pay with Cards / Net Banking or Cash on Delivery below.
                        </p>
                        <a
                          href={PLAY_STORE_URL}
                          onClick={(e) => e.stopPropagation()}
                          className="ml-7 inline-flex items-center justify-center rounded-md bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700"
                        >
                          Update App
                        </a>
                      </div>
                    )}

                    {/* Cards / Netbanking / Wallets */}
                    <div
                      onClick={() => setPaymentMethod("online")}
                      className={`p-3 rounded-lg border-2 cursor-pointer transition-all ${
                        paymentMethod === "online"
                          ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 shadow-sm"
                          : "border-gray-200 dark:border-gray-800 hover:border-emerald-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${paymentMethod === "online" ? "border-emerald-600 bg-emerald-600" : "border-gray-400"}`}>
                            {paymentMethod === "online" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div>
                            <span className="font-semibold text-sm">💳 Cards / Net Banking / Wallets</span>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Debit/Credit Cards, Net Banking & Wallets
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Cash on Delivery */}
                    <div
                      onClick={() => setPaymentMethod("cod")}
                      className={`p-3 rounded-lg border-2 cursor-pointer transition-all ${
                        paymentMethod === "cod"
                          ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 shadow-sm"
                          : "border-gray-200 dark:border-gray-800 hover:border-emerald-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${paymentMethod === "cod" ? "border-emerald-600 bg-emerald-600" : "border-gray-400"}`}>
                            {paymentMethod === "cod" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div>
                            <span className="font-semibold text-sm">💵 Cash on Delivery (COD)</span>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Pay cash at doorstep when order arrives
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {paymentMethod === "cod" && (
                      <div className="bg-orange-50 dark:bg-orange-950/30 p-3 rounded-lg border border-orange-200 dark:border-orange-800 space-y-2 mt-3">
                        <p className="text-sm text-orange-800 dark:text-orange-200 font-medium flex items-start gap-2">
                          <AlertCircle className="h-5 w-5 shrink-0" />
                          To prevent accidental orders, please confirm:
                        </p>
                        <label className="flex items-start gap-3 cursor-pointer">
                          <input 
                            type="checkbox" 
                            className="mt-1 h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                            checked={codConfirmed}
                            onChange={(e) => setCodConfirmed(e.target.checked)}
                          />
                          <span className="text-sm text-gray-700 dark:text-gray-300">
                            I confirm I want to place this order using Cash on Delivery. I am ready to pay cash when the order arrives.
                          </span>
                        </label>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* --- EXPRESS COINS --- */}
                {hasFoodItems && user && coinWallet && (
                  <CoinCheckoutCard
                    balance={coinBalance}
                    earn={coinsToEarn}
                    useCoins={useCoins}
                    onUseCoinsChange={setUseCoinsWanted}
                    deliveryFee={deliveryFee}
                    deliveryAlreadyFree={deliveryFreeByCoupon}
                    disabled={isPlacingOrder}
                  />
                )}

                {/* --- COUPONS & OFFERS --- */}
                <Card className="mb-3">
                  <CardHeader className="p-3 pb-1">
                    <CardTitle className="flex items-center space-x-2 text-lg">
                      <Tag className="h-5 w-5" />
                      <span>Coupons & Offers</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-3 pt-0 space-y-2">
                    {appliedCoupon ? (
                      <div className={`flex items-start justify-between gap-2 rounded-lg border-2 border-dashed p-3 ${activeCoupon ? "border-green-500 bg-green-50 dark:bg-green-950/30" : "border-amber-400 bg-amber-50 dark:bg-amber-950/30"}`}>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 font-bold text-sm">
                            <CheckCircle2 className={`h-4 w-4 shrink-0 ${activeCoupon ? "text-green-600" : "text-amber-600"}`} />
                            {appliedCoupon.code}
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5">{appliedCoupon.description}</p>
                          {activeCoupon ? (
                            <p className="text-sm font-semibold text-green-700 dark:text-green-400 mt-1">You save ₹{pricing.discount.toFixed(2)}</p>
                          ) : (
                            <p className="text-sm font-semibold text-amber-700 dark:text-amber-400 mt-1">Add ₹{couponNeedsMore.toFixed(2)} more to use this coupon</p>
                          )}
                        </div>
                        <Button type="button" variant="ghost" size="sm" className="shrink-0 text-destructive h-8" onClick={removeCoupon} disabled={isPlacingOrder}>
                          <X className="h-4 w-4 mr-1" /> Remove
                        </Button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <Input
                          value={couponInput}
                          onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponError(null); }}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCoupon(couponInput); } }}
                          placeholder="Enter coupon code"
                          className="uppercase font-mono"
                          autoCapitalize="characters"
                          autoComplete="off"
                          maxLength={30}
                          disabled={isApplyingCoupon || isPlacingOrder}
                          data-testid="input-coupon"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => applyCoupon(couponInput)}
                          disabled={!couponInput.trim() || isApplyingCoupon || isPlacingOrder}
                          data-testid="button-apply-coupon"
                        >
                          {isApplyingCoupon ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
                        </Button>
                      </div>
                    )}
                    {couponError && (
                      <p className="text-sm text-destructive flex items-start gap-1.5">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" /> {couponError}
                      </p>
                    )}

                    {/* Offers the admin made public */}
                    {couponOffers.filter(o => o.code !== appliedCoupon?.code).length > 0 && (
                      <div className="space-y-2 pt-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Available offers</p>
                        {couponOffers.filter(o => o.code !== appliedCoupon?.code).map((offer) => {
                          const needs = Math.max(0, offer.minOrderAmount - subtotal);
                          const saving = needs === 0 ? priceOrder(subtotal, offer).discount : 0;
                          return (
                            <div key={offer.code} className="flex items-center justify-between gap-2 rounded-lg border p-2.5">
                              <div className="min-w-0">
                                <p className="font-mono font-bold text-sm">{offer.code}</p>
                                <p className="text-xs text-muted-foreground">{offer.description}</p>
                                {needs > 0 ? (
                                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">Add ₹{needs.toFixed(2)} more to unlock</p>
                                ) : saving > 0 ? (
                                  <p className="text-xs font-medium text-green-700 dark:text-green-400 mt-0.5">Save ₹{saving.toFixed(2)} on this order</p>
                                ) : null}
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="shrink-0 border-green-600 text-green-700 hover:bg-green-50 dark:text-green-400"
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
                  </CardContent>
                </Card>

                <Card className="sticky top-24">
                  <CardHeader className="p-3 pb-1">
                    <CardTitle className="text-lg">Price Summary</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-1 p-3 pt-0">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>₹{subtotal.toFixed(2)}</span>
                    </div>

                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">
                        Delivery Fee
                        {distanceInMeters !== null && (
                          <span className="ml-1 text-xs">({distanceInKm.toFixed(1)} km)</span>
                        )}
                      </span>
                      {pricing.deliveryDiscount > 0 ? (
                        <span>
                          <span className="line-through text-muted-foreground mr-1.5">₹{deliveryFee.toFixed(2)}</span>
                          <span className="text-green-600 font-semibold">{useCoins ? "FREE 🪙" : "FREE 🎉"}</span>
                        </span>
                      ) : (
                        <span>₹{deliveryFee.toFixed(2)}</span>
                      )}
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Convenience Fee</span>
                      <span>₹{convenienceFee.toFixed(2)}</span>
                    </div>
                    {pricing.smallOrderFee > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Small Order Fee</span>
                        <span>₹{pricing.smallOrderFee.toFixed(2)}</span>
                      </div>
                    )}
                    {smallOrderStep && (
                      <p className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" data-testid="small-order-fee-hint">
                        {smallOrderStep.feeAfter === 0
                          ? `Add items worth ₹${Math.ceil(smallOrderStep.addMore)} more to remove the small order fee`
                          : `Add items worth ₹${Math.ceil(smallOrderStep.addMore)} more to lower the small order fee to ₹${smallOrderStep.feeAfter}`}
                      </p>
                    )}
                    {activeCoupon && pricing.itemDiscount > 0 && (
                      <div className="flex justify-between text-sm text-green-700 dark:text-green-400 font-medium">
                        <span>Coupon ({activeCoupon.code})</span>
                        <span>−₹{pricing.itemDiscount.toFixed(2)}</span>
                      </div>
                    )}
                    <Separator />
                    <div className="flex justify-between font-semibold text-lg">
                      <span>Total</span>
                      <span>₹{total.toFixed(2)}</span>
                    </div>
                    {pricing.discount > 0 && (
                      <p className="text-right text-xs font-semibold text-green-700 dark:text-green-400">
                        🎉 You're saving ₹{pricing.discount.toFixed(2)} on this order
                      </p>
                    )}
                    {useCoins && (
                      <p className="text-right text-xs font-semibold text-amber-700 dark:text-amber-400">
                        🪙 {COINS_FOR_FREE_DELIVERY} Express Coins used for free delivery
                      </p>
                    )}
                    {coinsToEarn > 0 && (
                      <p className="text-right text-xs font-semibold text-amber-700 dark:text-amber-400">
                        🪙 +{coinsToEarn} Express Coins with this order
                      </p>
                    )}
                  </CardContent>
                  {isBelowMinOrder && (
                    <div className="px-6 pb-3">
                      <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>Minimum Order ₹{GROCERY_MIN_ORDER}</AlertTitle>
                        <AlertDescription>
                          Add ₹{(GROCERY_MIN_ORDER - subtotal).toFixed(2)} more to place your grocery order.
                        </AlertDescription>
                      </Alert>
                    </div>
                  )}
                  <CardFooter className="p-3 pt-0">
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={items.length === 0 || isPlacingOrder || isBelowMinOrder || servicesClosed || !isDeliverable || !userLocation || (paymentMethod === "cod" && !codConfirmed)}
                      data-testid="button-place-order"
                    >
                      {isPlacingOrder ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          {paymentMethod === "cod" ? "Placing your order…" : "Opening payment…"}
                        </>
                      ) : isBelowMinOrder ? (
                        `Add ₹${(GROCERY_MIN_ORDER - subtotal).toFixed(2)} more`
                      ) : servicesClosed ? (
                        "Services Closed"
                      ) : !isDeliverable ? (
                        "Not Deliverable"
                      ) : !userLocation ? (
                        "Select Address to Pay"
                      ) : paymentMethod === "cod" && !codConfirmed ? (
                        "Tick the COD confirmation above"
                      ) : paymentMethod === "cod" ? (
                        `Confirm COD Order (₹${total.toFixed(2)})`
                      ) : paymentMethod === "upi" ? (
                        `⚡ Pay via UPI (₹${total.toFixed(2)})`
                      ) : (
                        `Pay Securely (₹${total.toFixed(2)})`
                      )}
                    </Button>
                  </CardFooter>
                </Card>
              </div>

            </div>
          </form>
        </Form>
      </div>
    </div>
  );
}