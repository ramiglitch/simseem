import { Suspense } from "react";
import Storefront from "./Storefront";
import { COLLECTION_ROUTES } from "../simseem-data";

export function generateStaticParams() {
  const collectionSlugs = COLLECTION_ROUTES.flatMap((c) => [c.slug, ...(c.aliases ?? [])]);
  const routes = [
    "",
    "nouveaut-s",
    "catalogue",
    "livres-en-arabe",
    "politique-de-la-boutique",
    "search",
    "cart-page",
    ...collectionSlugs,
  ];
  return routes.map((route) => ({ slug: route ? route.split("/") : [] }));
}

export default async function RoutePage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug = [] } = await params;
  return (
    <Suspense
      fallback={
        <main className="catalog-message" aria-busy="true">
          Chargement de la librairie…
        </main>
      }
    >
      <Storefront routePath={`/${slug.join("/")}`} />
    </Suspense>
  );
}
