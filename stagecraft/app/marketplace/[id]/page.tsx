import { getProductById } from '@/app/actions/products';
import { ProductDetail } from '@/components/product/product-detail';
import { notFound } from 'next/navigation';

interface ProductPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { id } = await params;
  const { data: product, error } = await getProductById(id);

  if (error || !product) {
    notFound();
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pt-24">
      <ProductDetail product={product} />
    </div>
  );
}
