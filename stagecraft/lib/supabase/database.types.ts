// Public schema contract for PostgREST. Nullable defaults remain nullable on reads.
type Base = { id: string; created_at: string };
type Timed = Base & { updated_at: string };
type Profile = Timed & {
  email: string; full_name: string | null; avatar_url: string | null;
  bio: string | null; role: 'buyer' | 'seller' | 'both' | null;
};
type Product = Timed & {
  name: string; description: string; category: 'Costume' | 'Prop' | 'Equipment';
  tags: string[] | null; rental_price_per_day: number; purchase_price: number | null;
  image_url: string; owner_id: string; available: boolean | null;
  embedding: string | null; search_tsv: string | null;
};
type Rental = Timed & {
  product_id: string; renter_id: string; owner_id: string; start_date: string;
  end_date: string; total_price: number;
  status: 'pending' | 'confirmed' | 'active' | 'completed' | 'cancelled' | null;
};
type Item = Base & {
  product_id: string; quantity: number | null;
  rental_start_date: string | null; rental_end_date: string | null;
};
type Gig = Timed & {
  title: string; description: string; production_type: string; role_name: string | null;
  location: string; audition_date: string | null; performance_dates: string | null; posted_by: string;
};
type Order = Timed & {
  buyer_id: string; total_amount: number;
  status: 'pending' | 'paid' | 'shipped' | 'delivered' | 'cancelled' | null;
};

type FK<T extends string, C extends string, R extends string> = {
  foreignKeyName: `${T}_${C}_fkey`; columns: [C]; isOneToOne: false;
  referencedRelation: R; referencedColumns: ['id'];
};
type Person<T extends string, C extends string> = [
  FK<T, C, 'profiles'>, FK<T, C, 'public_profiles'>,
];
type Table<Row, RequiredKeys extends keyof Row, Relations = [], Writable = Row> = {
  Row: Row;
  Insert: Pick<Row, RequiredKeys> & Partial<Writable>;
  Update: Partial<Writable>;
  Relationships: Relations;
};
type SearchArgs = {
  match_threshold?: number; match_count?: number; filter_category?: string | null;
};
type Hit = Pick<Product, 'id' | 'name' | 'description' | 'category' | 'rental_price_per_day' | 'image_url'>
  & { similarity: number };

export type Database = {
  public: {
    Tables: {
      profiles: Table<Profile, 'id' | 'email'>;
      products: Table<Product, 'name' | 'description' | 'category' | 'rental_price_per_day' | 'image_url' | 'owner_id',
        Person<'products', 'owner_id'>, Omit<Product, 'embedding' | 'search_tsv'> & { embedding: number[] | string | null }>;
      rentals: Table<Rental, 'product_id' | 'owner_id' | 'renter_id' | 'start_date' | 'end_date' | 'total_price',
        [FK<'rentals', 'product_id', 'products'>, ...Person<'rentals', 'owner_id'>, ...Person<'rentals', 'renter_id'>]>;
      cart_items: Table<Item & { user_id: string }, 'product_id' | 'user_id',
        [FK<'cart_items', 'product_id', 'products'>, ...Person<'cart_items', 'user_id'>]>;
      gig_listings: Table<Gig, 'title' | 'description' | 'production_type' | 'location' | 'posted_by',
        Person<'gig_listings', 'posted_by'>>;
      orders: Table<Order, 'buyer_id' | 'total_amount', Person<'orders', 'buyer_id'>>;
      order_items: Table<Item & { order_id: string; price_per_item: number; is_rental: boolean | null },
        'order_id' | 'product_id' | 'price_per_item',
        [FK<'order_items', 'order_id', 'orders'>, FK<'order_items', 'product_id', 'products'>]>;
    };
    Views: {
      public_profiles: { Row: Pick<Profile, 'id' | 'full_name' | 'avatar_url'>; Relationships: [] };
    };
    Functions: {
      products_search_tsvector: {
        Args: { p_name: string; p_description: string; p_category: string; p_tags: string[] };
        Returns: string;
      };
      match_products: { Args: SearchArgs & { query_embedding: number[] }; Returns: Hit[] };
      search_products_hybrid: {
        Args: SearchArgs & { query_text: string; query_embedding?: number[] | null; rrf_k?: number };
        Returns: (Hit & Pick<Product, 'tags' | 'purchase_price' | 'available'> & { fts_rank: number; rrf_score: number })[];
      };
      check_product_availability: {
        Args: { p_product_id: string; p_start_date: string; p_end_date: string };
        Returns: { available: boolean; conflict_count: number; next_available_after: string | null }[];
      };
      submit_reservation_request: {
        Args: { p_default_start_date?: string; p_default_end_date?: string };
        Returns: { order_id: string; subtotal: number; estimated_tax: number; total_amount: number; item_count: number; status: string }[];
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
