import Link from 'next/link';
import Image from 'next/image';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatRentalDate } from '@/lib/pricing';

interface Rental {
  id: string;
  product_id?: string;
  start_date: string;
  end_date: string;
  total_price: number;
  status: string;
  products: {
    id?: string;
    name: string;
    image_url: string;
    category: string;
  } | null;
}

interface RentalHistoryProps {
  rentals: Rental[];
}

export function RentalHistory({ rentals }: RentalHistoryProps) {
  if (rentals.length === 0) {
    return (
      <div className="text-center py-12 px-4 border border-border rounded-xl bg-muted/20 space-y-3">
        <p className="font-medium text-foreground">No rental history yet.</p>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          Browse the theatrical catalog or ask the AI assistant to assemble a
          scene bundle and submit your first reservation request.
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <Link href="/marketplace">
            <Button variant="outline" size="sm">
              Browse Marketplace
            </Button>
          </Link>
          <Link href="/chat">
            <Button size="sm">Open AI Assistant</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="border border-border rounded-xl overflow-x-auto bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead>Rental Dates</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rentals.map((rental) => {
            const productHref = rental.product_id
              ? `/marketplace/${rental.product_id}`
              : null;

            return (
              <TableRow key={rental.id}>
                <TableCell>
                  <div className="flex items-center gap-3 min-w-[200px]">
                    <div className="relative w-12 h-12 rounded-md overflow-hidden border border-border bg-muted shrink-0">
                      <Image
                        src={
                          rental.products?.image_url ||
                          '/product-placeholder.svg'
                        }
                        alt={rental.products?.name || 'Product'}
                        fill
                        className="object-cover"
                        sizes="48px"
                      />
                    </div>
                    <div>
                      {productHref ? (
                        <Link
                          href={productHref}
                          className="font-medium hover:underline underline-offset-2"
                        >
                          {rental.products?.name || 'Catalog Item'}
                        </Link>
                      ) : (
                        <p className="font-medium">
                          {rental.products?.name || 'Catalog Item'}
                        </p>
                      )}
                      {rental.products?.category && (
                        <p className="text-xs text-muted-foreground">
                          {rental.products.category}
                        </p>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-sm whitespace-nowrap">
                  {formatRentalDate(rental.start_date)} –{' '}
                  {formatRentalDate(rental.end_date)}
                </TableCell>
                <TableCell className="font-medium whitespace-nowrap tabular-nums">
                  ${Number(rental.total_price).toFixed(2)}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      rental.status === 'confirmed' ||
                      rental.status === 'active'
                        ? 'default'
                        : rental.status === 'pending'
                          ? 'secondary'
                          : 'outline'
                    }
                    className="capitalize"
                  >
                    {rental.status}
                  </Badge>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
