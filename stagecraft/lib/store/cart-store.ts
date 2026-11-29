import { create } from 'zustand';
import { getCartItems } from '@/app/actions/cart';
import { calculateCartTotals } from '@/lib/pricing';

export interface CartItem {
  id: string;
  user_id?: string;
  product_id: string;
  quantity: number;
  rental_start_date?: string;
  rental_end_date?: string;
  products?: {
    id: string;
    name: string;
    description: string;
    category: string;
    rental_price_per_day: number;
    purchase_price?: number;
    image_url: string;
    available: boolean;
  };
}

interface CartStore {
  items: CartItem[];
  isOpen: boolean;
  isLoading: boolean;
  hasHydrated: boolean;
  setItems: (items: CartItem[]) => void;
  refreshCart: () => Promise<void>;
  addItem: (item: CartItem) => void;
  removeItem: (id: string) => void;
  updateQuantity: (id: string, quantity: number) => void;
  clearCart: () => void;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
  getItemCount: () => number;
  getTotalPrice: () => number;
}

export const useCartStore = create<CartStore>((set, get) => ({
  items: [],
  isOpen: false,
  isLoading: false,
  hasHydrated: false,

  setItems: (items) => set({ items, hasHydrated: true }),

  refreshCart: async () => {
    set({ isLoading: true });
    try {
      const result = await getCartItems();
      if (Array.isArray(result.data)) {
        set({ items: result.data as CartItem[], hasHydrated: true });
      } else if (result.needsAuth) {
        set({ items: [], hasHydrated: true });
      }
    } catch (error) {
      console.error('Failed to refresh cart store:', error);
    } finally {
      set({ isLoading: false });
    }
  },

  addItem: (item) =>
    set((state) => {
      const existingItem = state.items.find(
        (i) => i.product_id === item.product_id,
      );
      if (existingItem) {
        return {
          items: state.items.map((i) =>
            i.product_id === item.product_id
              ? { ...i, quantity: i.quantity + 1 }
              : i,
          ),
        };
      }
      return { items: [...state.items, item] };
    }),

  removeItem: (id) =>
    set((state) => ({
      items: state.items.filter((item) => item.id !== id),
    })),

  updateQuantity: (id, quantity) =>
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id ? { ...item, quantity } : item,
      ),
    })),

  clearCart: () => set({ items: [] }),

  openCart: () => set({ isOpen: true }),

  closeCart: () => set({ isOpen: false }),

  toggleCart: () => set((state) => ({ isOpen: !state.isOpen })),

  getItemCount: () => {
    const { items } = get();
    return items.reduce((total, item) => total + item.quantity, 0);
  },

  getTotalPrice: () => {
    const { items } = get();
    return calculateCartTotals(items).subtotal;
  },
}));
