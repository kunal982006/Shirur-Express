// client/src/hooks/use-cart-store.ts (FIXED)

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { haptic } from '@/lib/native-app';
import { playUiSound } from '@/lib/ui-sound';

// Define the type for a single item in the cart
interface CartItem {
  id: string;
  name: string;
  price: number;
  imageUrl?: string;
  quantity: number;
  providerId?: string;
  itemType?: 'grocery' | 'street_food' | 'service' | 'restaurant' | 'cake'; // Added itemType
  /** Add-on dish: can only stay in the cart next to a main dish. */
  addOn?: boolean;
}

// When the last main dish leaves the cart, its add-ons go with it.
const dropOrphanAddOns = (items: CartItem[]) => (items.some((i) => !i.addOn) ? items : []);

// Define the state and actions for our cart store
interface CartState {
  items: CartItem[];
  addItem: (item: Omit<CartItem, 'quantity'>) => void;
  removeItem: (itemId: string) => void;
  // --- YEH NAINA ACTION ADD KIYA ---
  updateQuantity: (itemId: string, amount: number) => void;
  clearCart: () => void;
  /** Updates prices of items already in the cart (e.g. after the shop changes them). */
  setPrices: (prices: Record<string, number>) => void;
  getItemCount: () => number;
  getTotalPrice: () => number;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],

      // Action to add an item to the cart
      addItem: (newItem) => {
        const currentItems = get().items;
        const existingItem = currentItems.find((item) => item.id === newItem.id);

        // Check for provider mismatch
        if (currentItems.length > 0 && newItem.providerId) {
          const currentProviderId = currentItems[0].providerId;
          if (currentProviderId && currentProviderId !== newItem.providerId) {
            // Different provider, clear cart first (or ask user, but for now auto-clear/replace is simpler for MVP or just alert)
            // Let's go with: Clear cart and add new item (User might lose data, but it enforces single vendor)
            // Better UX: Don't add and return false? But this is a void function.
            // Let's just clear it for now to enforce the rule strictly.
            set({ items: [] });
          }
        }

        if (existingItem) {
          // Agar item pehle se hai, toh updateQuantity ko call karo
          get().updateQuantity(newItem.id, 1);
        } else {
          // Naya item hai, quantity 1 ke saath add karo
          haptic();
          playUiSound("add");
          set((state) => ({
            items: [...state.items, { ...newItem, quantity: 1 }],
          }));
        }
      },

      // Action to remove an item from the cart
      removeItem: (itemId) => {
        haptic();
        set((state) => ({
          items: dropOrphanAddOns(state.items.filter((item) => item.id !== itemId)),
        }));
      },

      // --- YEH HAI POORA NAYA LOGIC ---
      // Action to update quantity (increase or decrease)
      updateQuantity: (itemId, amount) => {
        haptic();
        if (amount > 0) playUiSound("add");
        set((state) => ({
          items: state.items
            .map((item) => {
              if (item.id === itemId) {
                const newQuantity = item.quantity + amount;
                // Agar quantity 0 ya usse kam ho jaye, toh item ko remove kar do
                if (newQuantity <= 0) {
                  return null; // Isko baad me filter kar denge
                }
                return { ...item, quantity: newQuantity };
              }
              return item;
            })
            .filter((item): item is CartItem => item !== null), // null items ko hata do
        }));
        set((state) => ({ items: dropOrphanAddOns(state.items) }));
      },
      // --- NAYA LOGIC YAHAN KHATAM ---

      setPrices: (prices) => {
        const items = get().items;
        if (!items.some((item) => prices[item.id] !== undefined && prices[item.id] !== item.price)) return;
        set({ items: items.map((item) => (prices[item.id] !== undefined ? { ...item, price: prices[item.id] } : item)) });
      },

      // Action to clear the entire cart
      clearCart: () => {
        set({ items: [] });
      },

      // Function to get the total number of items in the cart
      getItemCount: () => {
        return get().items.reduce((total, item) => total + item.quantity, 0);
      },

      // Function to calculate the total price of all items
      getTotalPrice: () => {
        return get().items.reduce((total, item) => total + item.price * item.quantity, 0);
      },
    }),
    {
      name: 'cart-storage', // This name is used for saving the cart in local storage
    }
  )
);