import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { estimateDelivery, type Coordinates, type DeliveryEstimate } from '@/lib/location';

export type AddressLabel = 'Home' | 'Work' | 'Other';

export interface DeliveryAddress extends Coordinates {
  id: string;
  label: AddressLabel;
  houseDetails: string;      // House / flat no., floor, building
  landmark?: string;
  formattedAddress: string;  // Address resolved from the map pin
  // Typed by hand for someone else (no map pin): lat/lng are only Shirur's centre for
  // the fee estimate, so the order carries no pin and the rider uses the text + a call.
  manual?: boolean;
}

// What the address sheet should show when it opens.
// forName: the customer is picking the address of someone else (e.g. "Mom"), so their own GPS is not used.
export type SheetIntent =
  | { step: 'choose'; forName?: string }
  | { step: 'map'; locate?: boolean; pin?: { formattedAddress: string; lat: number; lng: number }; editId?: string; forName?: string };

const MAX_SAVED_ADDRESSES = 5;

export interface PreviousDetails {
  houseDetails: string;
  landmark?: string;
  label: AddressLabel;
}

interface DeliveryAddressState {
  address: DeliveryAddress | null;          // Address used for delivery right now
  savedAddresses: DeliveryAddress[];
  isSheetOpen: boolean;
  sheetIntent: SheetIntent;
  skipped: boolean;                         // New customer chose "Skip for now" (asked again at checkout)
  // House / landmark written for an address whose map pin was cleared (v2 reset):
  // filled in again when the customer confirms their location at checkout.
  previousDetails: PreviousDetails | null;
  skipAddress: () => void;
  saveAddress: (address: Omit<DeliveryAddress, 'id'> & { id?: string }) => DeliveryAddress;
  selectAddress: (id: string) => void;
  removeAddress: (id: string) => void;
  openSheet: (intent?: SheetIntent) => void;
  closeSheet: () => void;
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// Saved addresses are kept on this device; the customer picks one (or adds a new
// one) from the home page, restaurant list, checkout or settings.
export const useDeliveryAddress = create<DeliveryAddressState>()(
  persist(
    (set, get) => ({
      address: null,
      savedAddresses: [],
      isSheetOpen: false,
      sheetIntent: { step: 'choose' },
      skipped: false,
      previousDetails: null,
      skipAddress: () => set({ skipped: true, isSheetOpen: false }),
      saveAddress: (input) => {
        const saved: DeliveryAddress = { ...input, id: input.id || newId() };
        const others = get().savedAddresses.filter((item) => item.id !== saved.id);
        set({
          address: saved,
          savedAddresses: [saved, ...others].slice(0, MAX_SAVED_ADDRESSES),
          isSheetOpen: false,
          ...(saved.manual ? {} : { previousDetails: null }),
        });
        return saved;
      },
      selectAddress: (id) => {
        const found = get().savedAddresses.find((item) => item.id === id);
        if (found) set({ address: found, isSheetOpen: false });
      },
      removeAddress: (id) => {
        const { address, savedAddresses } = get();
        const remaining = savedAddresses.filter((item) => item.id !== id);
        set({
          savedAddresses: remaining,
          address: address?.id === id ? remaining[0] ?? null : address,
        });
      },
      // Also used directly as onClick, so ignore anything that isn't an intent (e.g. the click event)
      openSheet: (intent) => set({
        isSheetOpen: true,
        sheetIntent: intent && typeof intent === 'object' && 'step' in intent ? intent : { step: 'choose' },
      }),
      closeSheet: () => set({ isSheetOpen: false }),
    }),
    {
      name: 'shirur-delivery-address',
      version: 2,
      partialize: (state) => ({ address: state.address, savedAddresses: state.savedAddresses, skipped: state.skipped, previousDetails: state.previousDetails }),
      // v0 kept a single address without an id
      migrate: (persisted: any, version) => {
        let state = persisted || {};
        // v0 kept a single address without an id
        if (version === 0 && state.address) {
          const address = { ...state.address, id: state.address.id || newId() };
          state = { address, savedAddresses: [address] };
        }
        // v2: many saved pins were dropped in the wrong place. Clear every map pin once,
        // keep what the customer typed (flat no., landmark) to fill in again, and ask for
        // the location at checkout only (no popup on the home page for them).
        if (version < 2) {
          const pinned = (state.savedAddresses || []).filter((item: DeliveryAddress) => !item.manual);
          const source: DeliveryAddress | undefined =
            (state.address && !state.address.manual ? state.address : undefined) ?? pinned[0];
          const manual = (state.savedAddresses || []).filter((item: DeliveryAddress) => item.manual);
          const hadAddress = pinned.length > 0 || !!state.address;
          state = {
            ...state,
            address: null,
            savedAddresses: manual,
            skipped: hadAddress ? true : !!state.skipped,
            previousDetails: source?.houseDetails
              ? { houseDetails: source.houseDetails, landmark: source.landmark, label: source.label || 'Home' }
              : null,
          };
        }
        return state;
      },
    }
  )
);

export function formatFullAddress(address: Pick<DeliveryAddress, 'houseDetails' | 'landmark' | 'formattedAddress'>): string {
  return [
    address.houseDetails,
    address.landmark ? `Near ${address.landmark}` : null,
    address.formattedAddress,
  ].filter(Boolean).join(', ');
}

// First meaningful part of the address for compact headers, e.g. "Baburao Nagar".
export function shortAddress(address: Pick<DeliveryAddress, 'formattedAddress'>): string {
  const parts = address.formattedAddress
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !/^[A-Z0-9]{4,8}\+[A-Z0-9]{2,3}$/.test(part)); // drop plus codes like "R999+FHG"
  return parts.slice(0, 2).join(', ') || address.formattedAddress;
}

export function useDeliveryEstimate(provider?: { latitude?: string | number | null; longitude?: string | number | null } | null): DeliveryEstimate | null {
  const address = useDeliveryAddress((state) => state.address);
  return useMemo(
    () => estimateDelivery(address, provider),
    [address?.lat, address?.lng, provider?.latitude, provider?.longitude]
  );
}
