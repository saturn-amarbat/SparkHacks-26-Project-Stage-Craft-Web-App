import Link from "next/link";
import { getFeaturedProducts } from "@/app/actions/products";
import { ProductCard } from "@/components/product/product-card";
import { Button } from "@/components/ui/button";
import { FadeIn, StaggerContainer, StaggerItem } from "@/components/ui/motion";
import { ArrowRight, Search, Sparkles, Globe } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { data: featuredProducts } = await getFeaturedProducts(4);
  const featured = (featuredProducts || []).slice(0, 4);

  return (
    <div className="bg-background text-foreground overflow-x-hidden">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-16 md:py-24 space-y-20">
        {/* Hero Section */}
        <FadeIn className="text-center space-y-6 max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-border bg-secondary/70 text-foreground text-xs sm:text-sm font-medium">
            <span className="h-2 w-2 rounded-full bg-violet-700" />
            Theater · Film · Live Production
          </div>

          <h1 className="text-4xl sm:text-6xl md:text-7xl font-bold tracking-tight leading-[1.08] font-heading text-foreground">
            Theatrical rentals.
            <br />
            Reimagined.
          </h1>

          <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            Describe your scene, period, or technical cue—check availability and
            request a reservation in minutes.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-4">
            <Link href="/marketplace">
              <Button size="lg" className="w-full sm:w-auto rounded-full px-8 h-11 text-sm sm:text-base">
                Browse Marketplace
              </Button>
            </Link>
            <Link href="/chat">
              <Button
                size="lg"
                variant="outline"
                className="w-full sm:w-auto rounded-full px-8 h-11 text-sm sm:text-base border-border hover:bg-secondary/70"
              >
                <Sparkles className="w-4 h-4 mr-2 text-violet-700" />
                Ask AI Assistant
              </Button>
            </Link>
          </div>
        </FadeIn>

        {/* Bento Overview */}
        <StaggerContainer className="grid md:grid-cols-3 md:grid-rows-2 gap-6">
          <StaggerItem className="md:col-span-2 md:row-span-2">
            <div className="h-full rounded-2xl border border-border bg-card p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-xs">
              <div className="space-y-4">
                <div className="w-11 h-11 rounded-xl bg-secondary border border-border flex items-center justify-center">
                  <Search className="w-5 h-5 text-violet-700" />
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold font-heading tracking-tight">
                  Scene &amp; Character Search
                </h2>
                <p className="text-muted-foreground text-base leading-relaxed max-w-xl">
                  Search beyond exact keywords. Describe your character, era, or
                  lighting cue to find matching inventory and verify available
                  rental dates.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-secondary/50 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-mono uppercase tracking-wider">
                    Example Scene Prompt
                  </span>
                  <Link
                    href="/chat"
                    className="group inline-flex items-center gap-1 font-medium text-foreground hover:underline underline-offset-2"
                  >
                    <span>Try in Assistant</span>
                    <span
                      aria-hidden="true"
                      className="inline-block transition-transform duration-150 group-hover:translate-x-0.5"
                    >
                      →
                    </span>
                  </Link>
                </div>
                <p className="font-mono text-sm text-foreground bg-background border border-border rounded-lg px-3.5 py-2.5">
                  &quot;1920s noir Hamlet — formal attire and graveyard skull
                  prop&quot;
                </p>
                <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                  <span className="rounded-md bg-background border border-border px-2.5 py-1 text-foreground font-medium">
                    1920s Black Tuxedo · $45/day
                  </span>
                  <span className="rounded-md bg-background border border-border px-2.5 py-1 text-foreground font-medium">
                    Replica Human Skull (Yorick) · $15/day
                  </span>
                </div>
              </div>
            </div>
          </StaggerItem>

          <StaggerItem>
            <div className="h-full rounded-2xl border border-border bg-card p-6 flex flex-col justify-between gap-6 shadow-xs">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-secondary border border-border flex items-center justify-center">
                  <Globe className="w-5 h-5 text-violet-700" />
                </div>
                <h3 className="text-xl font-bold font-heading">
                  Theatrical Marketplace
                </h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Filter curated costumes, hand props, and stage tech by period,
                  category, and daily rate.
                </p>
              </div>
              <Link
                href="/marketplace"
                className="group inline-flex items-center text-sm font-medium text-foreground hover:text-violet-700 transition-colors"
              >
                Explore catalog{' '}
                <ArrowRight className="w-4 h-4 ml-1 transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </StaggerItem>

          <StaggerItem>
            <div className="h-full rounded-2xl border border-border bg-card p-6 flex flex-col justify-between gap-6 shadow-xs">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-secondary border border-border flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-violet-700" />
                </div>
                <h3 className="text-xl font-bold font-heading">Gigs</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Browse open theater roles, fight choreography calls, and
                  production crew opportunities.
                </p>
              </div>
              <Link
                href="/gigs"
                className="group inline-flex items-center text-sm font-medium text-foreground hover:text-violet-700 transition-colors"
              >
                View gigs{' '}
                <ArrowRight className="w-4 h-4 ml-1 transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </StaggerItem>
        </StaggerContainer>

        {/* Featured Catalog Strip */}
        {featured.length > 0 && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-border pb-4">
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold font-heading">
                  Featured Catalog
                </h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Available rentals ready for production scheduling.
                </p>
              </div>
              <Link
                href="/marketplace"
                className="group inline-flex items-center text-sm font-medium text-foreground hover:text-violet-700 transition-colors shrink-0"
              >
                View full catalog{' '}
                <ArrowRight className="w-4 h-4 ml-1 transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {featured.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
