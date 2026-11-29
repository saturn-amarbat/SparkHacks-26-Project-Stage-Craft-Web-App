import Link from 'next/link';
export default function CheckoutPreviewPage() {
  return <main className="container mx-auto px-4 pb-16 pt-24 max-w-2xl"><h1 className="text-4xl font-bold mb-4">Checkout preview</h1><p className="text-lg mb-6">This prototype does not process payments or reserve inventory. No order was placed and no confirmation email was sent. Your cart is unchanged.</p><Link className="underline" href="/cart">Return to cart</Link></main>;
}
