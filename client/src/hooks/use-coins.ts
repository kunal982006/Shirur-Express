import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import type { CoinOrderType } from "@shared/coins";

export type CoinEarning = {
  id: string;
  coins: number;
  orderType: CoinOrderType;
  orderId: string;
  shopName: string | null;
  createdAt: string;
};

export type CoinHistoryEntry = {
  id: string;
  kind: "earn" | "redeem";
  coins: number;
  orderType: CoinOrderType;
  orderId: string;
  shopName: string | null;
  orderStatus: string;
  /** false when the order was cancelled or declined, so the coins were taken back / returned. */
  counts: boolean;
  createdAt: string;
};

export type CoinWallet = {
  balance: number;
  coinsForFreeDelivery: number;
  deliveryFee: number;
  /** Coins earned that the customer hasn't claimed yet (they already count in balance). */
  unclaimed: CoinEarning[];
  history: CoinHistoryEntry[];
};

export const COIN_WALLET_KEY = ["/api/coins/wallet"] as const;

export function useCoinWallet() {
  const { user } = useAuth();
  return useQuery<CoinWallet>({
    queryKey: COIN_WALLET_KEY,
    queryFn: () => api.get("/coins/wallet").then((r) => r.data),
    enabled: !!user,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useClaimCoins() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api.post("/coins/claim", { ids }).then((r) => r.data as CoinWallet),
    onSuccess: (wallet) => queryClient.setQueryData(COIN_WALLET_KEY, wallet),
  });
}
