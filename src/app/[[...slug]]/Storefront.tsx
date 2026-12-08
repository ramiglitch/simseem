"use client";
/* eslint react/no-unescaped-entities: off */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Search,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Minus,
  Trash2,
  Lock,
  Tag,
  FileText,
  LoaderCircle,
} from "lucide-react";
import { productSlug, type Book, type StoreCategory } from "../catalog";
import {
  ALGERIA_WILAYA_TARIFFS,
  COLLECTION_ROUTES,
  SIMSEEM_IMAGES,
  SIMSEEM_SOCIALS,
  STATIC_SITE_PAGES,
  findCollectionByPath,
} from "../simseem-data";
import {
  WILAYAS_69,
  VERIFIED_LOCALITIES,
  getCommunesForWilaya,
  getLocalitiesForCommune,
  getVerifiedPostalCodesForCommune,
  type PostalCodeSource,
} from "@/lib/algeria-geo";

const money = (v?: number | null) =>
  v !== undefined && v !== null
    ? `${v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DA`
    : "Prix non communiqué";

const checkoutCustomerSchema = z.object({
  fullName: z.string().trim().min(2, "Entrez votre nom complet.").max(160),
  phone: z
    .string()
    .trim()
    .min(8, "Entrez un numéro de téléphone valide.")
    .max(24)
    .refine(
      (value) => /^(?:0[567]\d{8}|\+213[567]\d{8}|00213[567]\d{8})$/.test(value.replace(/[\s().-]/g, "")),
      "Entrez un numéro de téléphone algérien valide."
    ),
  wilaya: z.string().trim().min(2, "Choisissez votre wilaya.").max(120),
  commune: z.string().trim().min(2, "Entrez votre commune.").max(120),
  deliveryAddress: z.string().trim().min(8, "Ajoutez une adresse de livraison complète.").max(1000),
  notes: z.string().trim().max(1000).optional(),
});

type CheckoutCustomer = z.infer<typeof checkoutCustomerSchema>;
type CartLine = { productId: string; quantity: number };
type CheckoutResult = { orderNumber: string; total: number; message: string };

function isBookInStock(book: Book) {
  return (
    book.stock_quantity !== null &&
    book.stock_quantity > 0 &&
    book.availability === "available" &&
    book.price !== null
  );
}

function getAvailabilityLabel(book: Book) {
  if (book.availability === "unavailable") return "Rupture de stock";
  if (book.stock_quantity === null) return "Stock à confirmer";
  return "Rupture de stock";
}

function Cover({ book }: { book: Book }) {
  const [failed, setFailed] = useState(false);
  if (!book.cover_image_url || failed) {
    return (
      <div className="missing-cover" role="img" aria-label={`Couverture indisponible pour ${book.title}`}>
        <span>{book.title}</span>
        {book.author && <small>{book.author}</small>}
      </div>
    );
  }
  return (
    <Image
      src={book.cover_image_url}
      alt={`Couverture de ${book.title}`}
      width={300}
      height={420}
      unoptimized
      onError={() => setFailed(true)}
    />
  );
}

type PublicStoreSettings = {
  store_name?: string;
  contact_phone?: string;
  contact_email?: string;
  whatsapp_admin_display?: string;
  announcement_banner?: string;
  delivery_policy?: string;
  instagram_url?: string;
  facebook_url?: string;
  promotions_enabled?: boolean;
  store_open?: boolean;
};

type DbShippingRate = {
  wilaya_code: string;
  wilaya_name: string;
  domicile_fee: number;
  stop_desk_fee: number;
  estimated_days?: string;
  provider?: string;
  is_active?: boolean;
};

function SocialLinks({ instagramUrl }: { instagramUrl?: string }) {
  const href = instagramUrl || SIMSEEM_SOCIALS.instagram;
  return (
    <div className="simseem-socials">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Instagram Librairie Cheikh"
        className="social-ig"
      >
        <Image src={SIMSEEM_IMAGES.instagramIcon} alt="Instagram" width={26} height={26} unoptimized />
      </a>
    </div>
  );
}

function CartBagIcon({ count }: { count: number }) {
  return (
    <span className="simseem-bag-svg" aria-hidden="true">
      <svg viewBox="0 0 36 40" width="32" height="36" fill="none">
        <path
          d="M11 13V10C11 6.134 14.134 3 18 3C21.866 3 25 6.134 25 10V13"
          stroke="#035772"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M6 13H30L32.5 36.5C32.6 37.6 31.7 38.5 30.6 38.5H5.4C4.3 38.5 3.4 37.6 3.5 36.5L6 13Z"
          fill="#035772"
        />
      </svg>
      <span className="simseem-bag-count">{count}</span>
    </span>
  );
}

function Header({
  activePath,
  cartCount,
  books,
  categories,
  instagramUrl,
  onCart,
}: {
  activePath: string;
  cartCount: number;
  books: Book[];
  categories: StoreCategory[];
  instagramUrl?: string;
  onCart: () => void;
}) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const trimmed = query.trim().toLowerCase();
  const matchingBooks = useMemo(() => {
    if (!trimmed) return [];
    return books
      .filter((b) => `${b.title} ${b.author || ""} ${b.category || ""}`.toLowerCase().includes(trimmed))
      .slice(0, 4);
  }, [books, trimmed]);

  const matchingPages = useMemo(() => {
    if (!trimmed) return [];
    return STATIC_SITE_PAGES.filter((p) => `${p.title} ${p.snippet}`.toLowerCase().includes(trimmed)).slice(0, 3);
  }, [trimmed]);

  const isCollectionActive = Boolean(findCollectionByPath(activePath));
  const isCatalogueActive = activePath === "/catalogue" || isCollectionActive;

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    setFocused(false);
    setMobileOpen(false);
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : "/search");
  };

  return (
    <header className="simseem-header">
      <div className="simseem-header-inner">
        <div className="simseem-header-top">
          <div className="simseem-header-left">
            <button
              type="button"
              aria-label="Ouvrir le menu"
              className="simseem-mobile-toggle"
              onClick={() => setMobileOpen((v) => !v)}
            >
              {mobileOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
            <Link href="/" className="simseem-logo">
              Simseem
            </Link>
          </div>
          <SocialLinks instagramUrl={instagramUrl} />
        </div>

        <div className="simseem-header-bar">
          <nav
            aria-label="Site"
            className={mobileOpen ? "simseem-nav is-open" : "simseem-nav"}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) setMobileOpen(false);
            }}
          >
            <Link href="/" className={activePath === "/" ? "is-active" : ""}>
              Accueil
            </Link>
            <Link href="/nouveaut-s" className={activePath.includes("nouveaut") ? "is-active" : ""}>
              Nouveautés
            </Link>
            <div className="simseem-nav-dropdown">
              <Link href="/catalogue" className={isCatalogueActive ? "is-active" : ""}>
                Catalogue
              </Link>
              <div className="simseem-dropdown-menu">
                <Link href="/catalogue">Tout le catalogue</Link>
                {categories.length > 0
                  ? categories.map((cat) => (
                      <Link key={cat.id} href={`/catalogue?category=${encodeURIComponent(cat.slug)}`}>
                        {cat.name}
                      </Link>
                    ))
                  : COLLECTION_ROUTES.slice(0, 12).map((col) => (
                      <Link key={col.slug} href={`/${col.slug}`}>
                        {col.title}
                      </Link>
                    ))}
              </div>
            </div>
            <Link href="/livres-en-arabe" className={activePath === "/livres-en-arabe" ? "is-active" : ""}>
              A propos
            </Link>
            <Link
              href="/politique-de-la-boutique"
              className={activePath.includes("politique") ? "is-active" : ""}
            >
              Politique de la boutique
            </Link>
          </nav>

          <div className="simseem-header-actions">
            <div className="simseem-search-wrap" ref={searchRef}>
              <form className="simseem-search-form" onSubmit={submitSearch}>
                <input
                  type="search"
                  placeholder="Rechercher..."
                  aria-label="Rechercher sur le site"
                  value={query}
                  onFocus={() => setFocused(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setFocused(true);
                  }}
                />
                <button type="submit" aria-label="Lancer la recherche">
                  <Search size={18} />
                </button>
              </form>

              {focused && trimmed.length > 0 && (
                <div className="simseem-search-autocomplete" role="listbox">
                  {matchingBooks.length > 0 && (
                    <div className="ac-group">
                      <div className="ac-heading">Articles</div>
                      {matchingBooks.map((book) => (
                        <Link
                          key={book.id}
                          href={`/product-page/${book.slug || productSlug(book.title)}`}
                          className="ac-book-row"
                          onClick={() => setFocused(false)}
                        >
                          <div className="ac-thumb">
                            <Cover book={book} />
                          </div>
                          <div>
                            <strong>{book.title}</strong>
                            <span>{money(book.price)}</span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                  {matchingPages.length > 0 && (
                    <div className="ac-group">
                      <div className="ac-heading">Autres pages</div>
                      {matchingPages.map((p) => (
                        <Link
                          key={p.path}
                          href={p.path}
                          className="ac-page-row"
                          onClick={() => setFocused(false)}
                        >
                          <strong>{p.title}</strong>
                          <span>{p.snippet}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  <Link
                    href={`/search?q=${encodeURIComponent(query.trim())}`}
                    className="ac-all-link"
                    onClick={() => setFocused(false)}
                  >
                    Rechercher tout « {query.trim()} »
                  </Link>
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label={`Panier avec ${cartCount} éléments`}
              className="simseem-cart-btn"
              onClick={onCart}
            >
              <CartBagIcon count={cartCount} />
            </button>
          </div>
        </div>
      </div>

      {mobileOpen && (
        <button
          type="button"
          aria-label="Fermer le menu"
          className="menu-shade"
          onClick={() => setMobileOpen(false)}
        />
      )}
    </header>
  );
}

function BookCard({
  book,
  onQuick,
  add,
  showAddButton = false,
  showNewBadge = false,
}: {
  book: Book;
  onQuick: (b: Book) => void;
  add: (b: Book) => void;
  showAddButton?: boolean;
  showNewBadge?: boolean;
}) {
  const inStock = isBookInStock(book);
  const availabilityLabel = getAvailabilityLabel(book);
  const href = `/product-page/${book.slug || productSlug(book.title)}`;
  const badgeText = book.is_demo ? "DÉMO" : showNewBadge || book.is_new ? "2026" : null;

  return (
    <article className="simseem-card">
      <div className="simseem-card-media">
        <Link href={href} className="cover-link" aria-label={book.title}>
          <Cover book={book} />
        </Link>
        {badgeText && <span className="simseem-badge">{badgeText}</span>}
        <button type="button" className="simseem-quick-bar" onClick={() => onQuick(book)}>
          Aperçu rapide
        </button>
      </div>
      <Link className="simseem-card-title" href={href}>
        {book.title}
      </Link>
      <div className="simseem-card-rule" aria-hidden="true" />
      <div className="simseem-card-price">{inStock ? money(book.price) : availabilityLabel}</div>
      {showAddButton && (
        <button
          type="button"
          className="simseem-card-add"
          disabled={!inStock}
          onClick={() => add(book)}
        >
          {inStock ? "Ajouter au panier" : "Rupture de stock"}
        </button>
      )}
    </article>
  );
}

function Footer({ storeName, contactPhone, contactEmail }: { storeName: string; contactPhone: string; contactEmail: string }) {
  return (
    <footer className="simseem-footer">
      <div className="simseem-footer-inner">
        <Link href="/" className="simseem-footer-brand">
          {storeName}
        </Link>

        <div className="simseem-newsletter">
          <h3>Contact & Commandes</h3>
          <p style={{ margin: "0 0 8px", fontSize: 13.5, opacity: 0.9 }}>
            Tél : <a href={`tel:${contactPhone.replace(/\s+/g, "")}`} style={{ color: "inherit", textDecoration: "underline" }}>{contactPhone}</a>
            {" · "}
            <a href={`mailto:${contactEmail}`} style={{ color: "inherit", textDecoration: "underline" }}>{contactEmail}</a>
          </p>
        </div>

        <div className="simseem-footer-links">
          <Link href="/">Accueil</Link>
          <Link href="/nouveaut-s">Nouveautés</Link>
          <Link href="/catalogue">Catalogue</Link>
          <Link href="/livres-en-arabe">A propos</Link>
          <Link href="/politique-de-la-boutique">Politique de la boutique</Link>
          <Link href="/cart-page">Mon panier</Link>
        </div>

        <p className="simseem-copyright">©{new Date().getFullYear()} {storeName}</p>
      </div>
    </footer>
  );
}

export default function Storefront({ routePath }: { routePath: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [books, setBooks] = useState<Book[]>([]);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [storeSettings, setStoreSettings] = useState<PublicStoreSettings>({});
  const [dbShippingRates, setDbShippingRates] = useState<DbShippingRate[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [quick, setQuick] = useState<Book | null>(null);
  const [quickQty, setQuickQty] = useState(1);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartReady, setCartReady] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const [promoOpen, setPromoOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; name: string; discountAmount: number } | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoMsg, setPromoMsg] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [cartNote, setCartNote] = useState("");
  const [selectedWilayaCode, setSelectedWilayaCode] = useState("15");
  const [deliveryMode, setDeliveryMode] = useState<"domicile" | "stopDesk">("domicile");

  const [sort, setSort] = useState("recent");
  const [availabilityFilter, setAvailabilityFilter] = useState("Tout");
  const [page, setPage] = useState(1);
  const [catalogueLimit, setCatalogueLimit] = useState(18);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [catSectionOpen, setCatSectionOpen] = useState(true);
  const [priceSectionOpen, setPriceSectionOpen] = useState(true);

  const [detailQuantity, setDetailQuantity] = useState(1);
  const [carouselOffset, setCarouselOffset] = useState(0);

  const [searchDraft, setSearchDraft] = useState<string | null>(null);
  const [searchTab, setSearchTab] = useState<"all" | "products" | "pages">("all");
  const [wilayaFilter, setWilayaFilter] = useState("");

  const [checkoutError, setCheckoutError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<CheckoutResult | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<1 | 2 | 3>(1);
  const [payEmail, setPayEmail] = useState("");
  const [payFirstName, setPayFirstName] = useState("");
  const [payLastName, setPayLastName] = useState("");
  const [payCommuneId, setPayCommuneId] = useState("");
  const [payLocalityId, setPayLocalityId] = useState("");
  const [payPostalCode, setPayPostalCode] = useState("");
  const [payPostalSource, setPayPostalSource] = useState<PostalCodeSource | null>(null);

  const queryParam = searchParams.get("q") || searchParams.get("search") || "";
  const searchInput = searchDraft ?? queryParam;
  const categorySlug = searchParams.get("category") || "";

  const form = useForm<CheckoutCustomer>({
    resolver: zodResolver(checkoutCustomerSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      wilaya: "Tizi Ouzou",
      commune: "",
      deliveryAddress: "",
      notes: "",
    },
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem("simseem-cart-v1") || "[]");
        if (Array.isArray(saved)) {
          setCart(
            saved.filter(
              (line): line is CartLine =>
                typeof line?.productId === "string" &&
                Number.isInteger(line?.quantity) &&
                line.quantity > 0 &&
                line.quantity <= 100
            )
          );
        }
      } catch {
        localStorage.removeItem("simseem-cart-v1");
      }
      setCartReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (cartReady) {
      localStorage.setItem("simseem-cart-v1", JSON.stringify(cart));
    }
  }, [cart, cartReady]);

  useEffect(() => {
    let alive = true;
    fetch("/api/products", { cache: "no-store" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error || "Le catalogue est indisponible.");
        return body;
      })
      .then((data) => {
        if (alive) {
          setBooks(
            data.products.map((p: Record<string, unknown>) => ({
              ...p,
              price: p.price === null ? null : Number(p.price),
              stock_quantity: p.stock_quantity === null ? null : Number(p.stock_quantity),
              category: data.categories.find((c: StoreCategory) => c.id === p.category_id)?.name ?? null,
            }))
          );
          setCategories(data.categories);
          setLoadingCatalog(false);
        }
      })
      .catch((e) => {
        if (alive) {
          setCatalogError(e instanceof Error ? e.message : "Le catalogue est indisponible.");
          setLoadingCatalog(false);
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/store-config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!alive || !data) return;
        if (data.settings && typeof data.settings === "object") {
          setStoreSettings(data.settings as PublicStoreSettings);
        }
        if (Array.isArray(data.shippingRates) && data.shippingRates.length > 0) {
          setDbShippingRates(data.shippingRates as DbShippingRate[]);
        }
      })
      .catch(() => {
        // Storefront continues with safe defaults if store-config is temporarily unreachable.
      });
    return () => {
      alive = false;
    };
  }, []);

  const add = (book: Book, quantity = 1) =>
    setCart((lines) => {
      if (!isBookInStock(book)) return lines;
      const found = lines.find((line) => line.productId === book.id);
      if (found) {
        return lines.map((line) =>
          line.productId === book.id
            ? { ...line, quantity: Math.min(book.stock_quantity!, 100, line.quantity + quantity) }
            : line
        );
      }
      return [...lines, { productId: book.id, quantity: Math.min(book.stock_quantity!, 100, quantity) }];
    });

  const setQty = (productId: string, quantity: number) =>
    setCart((lines) =>
      quantity < 1
        ? lines.filter((line) => line.productId !== productId)
        : lines.map((line) => (line.productId === productId ? { ...line, quantity } : line))
    );

  const path = decodeURIComponent(routePath || "/");
  const isHome = path === "/";
  const isNew = path.includes("nouveaut");
  const isAbout = path === "/livres-en-arabe";
  const isPolicy = path.includes("politique");
  const isProduct = path.includes("product-page");
  const isSearch = path === "/search";
  const isCartPage = path === "/cart-page";
  const isCatalogue = path === "/catalogue";
  const activeCollection = findCollectionByPath(path);

  const selectedCategory =
    categories.find((c) => c.slug === categorySlug) ||
    (activeCollection
      ? categories.find(
          (c) =>
            c.slug.toLowerCase() === activeCollection.slug.toLowerCase() ||
            c.name.toLowerCase().includes(activeCollection.title.toLowerCase().split(" ")[0])
        )
      : undefined);

  const activeBookIndex = isProduct
    ? books.findIndex((book) => (book.slug || productSlug(book.title)) === path.split("/").pop())
    : -1;
  const activeBook = activeBookIndex >= 0 ? books[activeBookIndex] : null;
  const prevBook = activeBookIndex > 0 ? books[activeBookIndex - 1] : null;
  const nextBook = activeBookIndex >= 0 && activeBookIndex < books.length - 1 ? books[activeBookIndex + 1] : null;

  const filteredProducts = useMemo(() => {
    let list = [...books];
    if (selectedCategory) {
      list = list.filter((book) => book.category_id === selectedCategory.id);
    } else if (activeCollection && activeCollection.slug === "livres-en-promotion") {
      list = [];
    }
    if (isNew) {
      const onlyNew = list.filter((book) => book.is_new);
      if (onlyNew.length > 0) list = onlyNew;
    }
    if (availabilityFilter === "En stock") {
      list = list.filter(isBookInStock);
    }
    if (queryParam) {
      const q = queryParam.toLowerCase();
      list = list.filter((book) =>
        `${book.title} ${book.author || ""} ${book.description || ""} ${book.category || ""}`
          .toLowerCase()
          .includes(q)
      );
    }
    if (minPrice) list = list.filter((book) => book.price !== null && book.price >= Number(minPrice));
    if (maxPrice) list = list.filter((book) => book.price !== null && book.price <= Number(maxPrice));

    if (sort === "price-asc") list.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    if (sort === "price-desc") list.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
    if (sort === "name-asc") list.sort((a, b) => a.title.localeCompare(b.title, "fr"));
    if (sort === "name-desc") list.sort((a, b) => b.title.localeCompare(a.title, "fr"));
    return list;
  }, [books, selectedCategory, activeCollection, isNew, availabilityFilter, queryParam, sort, minPrice, maxPrice]);

  const searchMatchingPages = useMemo(() => {
    if (!queryParam.trim()) return STATIC_SITE_PAGES;
    const q = queryParam.toLowerCase();
    return STATIC_SITE_PAGES.filter((p) => `${p.title} ${p.snippet}`.toLowerCase().includes(q));
  }, [queryParam]);

  const nouveautesCarouselBooks = useMemo(() => {
    const featured = books.filter((b) => b.is_new || b.is_featured);
    return featured.length > 0 ? featured : books;
  }, [books]);

  const carouselPerView = 5;
  const maxCarouselOffset = Math.max(0, nouveautesCarouselBooks.length - carouselPerView);
  const safeOffset = Math.min(carouselOffset, maxCarouselOffset);
  const visibleCarouselBooks = nouveautesCarouselBooks.slice(safeOffset, safeOffset + carouselPerView);

  const pageSize = isNew ? 18 : 20;
  const pageCount = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const paginatedProducts = filteredProducts.slice((safePage - 1) * pageSize, safePage * pageSize);

  const cartProducts = cart
    .map((line) => ({ line, book: books.find((book) => book.id === line.productId) }))
    .filter((item): item is { line: CartLine; book: Book } => Boolean(item.book));

  const cartCount = cart.reduce((total, line) => total + line.quantity, 0);
  const cartSubtotal = cartProducts.reduce((total, item) => total + (item.book.price ?? 0) * item.line.quantity, 0);
  const cartValid =
    cartProducts.length > 0 &&
    cartProducts.length === cart.length &&
    cartProducts.every(
      ({ line, book }) =>
        book.price !== null &&
        book.stock_quantity !== null &&
        book.availability === "available" &&
        line.quantity <= book.stock_quantity
    );

  const activeTariffs = useMemo(() => {
    if (dbShippingRates.length > 0) {
      return dbShippingRates.map((r) => ({
        code: r.wilaya_code,
        name: r.wilaya_name,
        domicile: Number(r.domicile_fee || 0),
        stopDesk: Number(r.stop_desk_fee || 0),
      }));
    }
    return ALGERIA_WILAYA_TARIFFS;
  }, [dbShippingRates]);

  const selectedWilayaGeo =
    WILAYAS_69.find((w) => w.code === selectedWilayaCode) || WILAYAS_69[14];
  const selectedWilaya =
    activeTariffs.find((w) => w.code === selectedWilayaCode) ||
    (selectedWilayaGeo.parent_wilaya_code
      ? activeTariffs.find((w) => w.code === selectedWilayaGeo.parent_wilaya_code)
      : undefined) ||
    activeTariffs[0] ||
    ALGERIA_WILAYA_TARIFFS[14];
  const estimatedShipping = deliveryMode === "domicile" ? selectedWilaya.domicile : selectedWilaya.stopDesk;

  const storeName = storeSettings.store_name || "Librairie Cheikh";
  const contactPhone = storeSettings.contact_phone || SIMSEEM_SOCIALS.phoneDisplay;
  const contactEmail = storeSettings.contact_email || SIMSEEM_SOCIALS.email;
  const whatsappDigits = (storeSettings.whatsapp_admin_display || contactPhone).replace(/\D/g, "");

  const payCommunes = useMemo(() => getCommunesForWilaya(selectedWilayaCode), [selectedWilayaCode]);
  const payVerifiedPostals = useMemo(() => {
    if (!payCommuneId || payCommuneId === "__manual__") return [];
    return getVerifiedPostalCodesForCommune(payCommuneId);
  }, [payCommuneId]);

  function handlePayWilayaChange(newCode: string) {
    setSelectedWilayaCode(newCode);
    const w = WILAYAS_69.find((item) => item.code === newCode);
    form.setValue("wilaya", w ? w.name_fr : "");
    // Reset all dependent fields strictly when Wilaya changes
    setPayCommuneId("");
    setPayLocalityId("");
    setPayPostalCode("");
    setPayPostalSource(null);
    setCheckoutError("");
    form.setValue("commune", "");
  }

  function handlePayCommuneChange(newCommuneId: string) {
    setPayCommuneId(newCommuneId);
    setPayLocalityId("");
    setPayPostalCode("");
    setPayPostalSource(null);
    setCheckoutError("");
    if (newCommuneId === "__manual__" || !newCommuneId) {
      form.setValue("commune", "");
      return;
    }
    const found = payCommunes.find((c) => c.id === newCommuneId);
    if (found) form.setValue("commune", found.name_fr);

    const locs = getLocalitiesForCommune(newCommuneId);
    const verified = getVerifiedPostalCodesForCommune(newCommuneId);
    if (verified.length === 1) {
      if (locs.length === 1) setPayLocalityId(locs[0].id);
      setPayPostalCode(verified[0].code);
      setPayPostalSource("verified_autofill");
    }
  }

  const filteredWilayas = useMemo(() => {
    const q = wilayaFilter.trim().toLowerCase();
    if (!q) return activeTariffs;
    return activeTariffs.filter(
      (w) => w.name.toLowerCase().includes(q) || w.code.includes(q)
    );
  }, [wilayaFilter, activeTariffs]);

  const openCheckoutModal = () => {
    form.setValue("wilaya", selectedWilaya.name);
    if (cartNote.trim()) {
      form.setValue("notes", cartNote.trim());
    }
    setCheckoutStep(1);
    setCheckoutError("");
    setCheckoutOpen(true);
  };

  async function advanceFromStep1() {
    const combinedName = `${payFirstName.trim()} ${payLastName.trim()}`.trim();
    form.setValue("fullName", combinedName, { shouldValidate: true });
    form.setValue("wilaya", selectedWilayaGeo.name_fr, { shouldValidate: true });
    const ok = await form.trigger(["fullName", "phone", "wilaya", "commune", "deliveryAddress"]);
    if (!ok) return;
    if (!payPostalCode.trim()) {
      setCheckoutError(
        payVerifiedPostals.length > 1
          ? "Sélectionnez le code postal correspondant à votre localité."
          : "Le code postal est requis (5 chiffres)."
      );
      return;
    }
    if (!/^\d{5}$/.test(payPostalCode.trim())) {
      setCheckoutError("Le code postal doit contenir exactement 5 chiffres (ex: 06000, 16000).");
      return;
    }
    setCheckoutError("");
    setCheckoutStep(2);
  }

  async function placeOrder(values: CheckoutCustomer) {
    setSubmitting(true);
    setCheckoutError("");
    try {
      let key = sessionStorage.getItem("simseem-checkout-key");
      if (!key) {
        key = crypto.randomUUID();
        sessionStorage.setItem("simseem-checkout-key", key);
      }
      const extraNotes = [
        payEmail.trim() ? `Email: ${payEmail.trim()}` : "",
        `Mode: ${deliveryMode === "domicile" ? "Domicile" : "Stop-Desk"}`,
        values.notes?.trim() || "",
      ]
        .filter(Boolean)
        .join(" | ");
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: key,
          customer: {
            ...values,
            wilaya: selectedWilayaGeo.code,
            locality: payLocalityId || null,
            postalCode: payPostalCode.trim() || null,
            postalCodeSource: payPostalCode.trim() ? payPostalSource ?? "customer_manual" : null,
            notes: extraNotes || undefined,
          },
          deliveryMode: deliveryMode === "stopDesk" ? "stop_desk" : "domicile",
          couponCode: appliedPromo?.code ?? null,
          items: cart.map(({ productId, quantity }) => ({ productId, quantity })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "La commande n'a pas pu être enregistrée.");
      setConfirmation(result);
      setCart([]);
      setCheckoutOpen(false);
      setCartOpen(true);
      sessionStorage.removeItem("simseem-checkout-key");
      form.reset();
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : "La commande n'a pas pu être enregistrée.");
    } finally {
      setSubmitting(false);
    }
  }

  const listingTitle = isNew
    ? "Nouveautés"
    : selectedCategory?.name || activeCollection?.title || "Catalogue";

  return (
    <>
      <Header
        activePath={path}
        cartCount={cartCount}
        books={books}
        categories={categories}
        instagramUrl={storeSettings.instagram_url}
        onCart={() => {
          setCartOpen(true);
          setConfirmation(null);
        }}
      />

      {/* 1. HOMEPAGE (/) */}
      {isHome && (
        <main className="simseem-main">
          <section className="simseem-hero">
            <div className="simseem-hero-media">
              <Image
                src={SIMSEEM_IMAGES.heroBooks}
                alt="Pile de bouquins"
                fill
                sizes="(max-width: 900px) 100vw, 50vw"
                priority
                unoptimized
              />
            </div>
            <div className="simseem-hero-copy">
              <h1>Simseem</h1>
              <p>
                Le site officiel de la librairie Cheikh. Nous vous proposons une vaste collection de titres,
                faites votre choix en un clic et le livre sera chez vous dans les meilleurs délais.
              </p>
              <Link href="/catalogue" className="simseem-taupe-pill">
                Catalogue
              </Link>
            </div>
          </section>

          <section className="simseem-home-nouveautes">
            <h2>Nouveautés</h2>
            {catalogError ? (
              <p className="catalog-message" role="status">
                {catalogError}
              </p>
            ) : loadingCatalog ? (
              <p className="catalog-message">Chargement des nouveautés…</p>
            ) : visibleCarouselBooks.length === 0 ? (
              <p className="catalog-message">Il n'y a aucun article à afficher pour le moment.</p>
            ) : (
              <div className="simseem-carousel-wrap">
                <button
                  type="button"
                  className="simseem-carousel-arrow left"
                  aria-label="Article précédent"
                  disabled={safeOffset === 0}
                  onClick={() => setCarouselOffset((v) => Math.max(0, v - 1))}
                >
                  <ChevronLeft size={28} />
                </button>
                <div className="simseem-carousel-grid">
                  {visibleCarouselBooks.map((book) => (
                    <BookCard
                      key={book.id}
                      book={book}
                      onQuick={(b) => {
                        setQuick(b);
                        setQuickQty(1);
                      }}
                      add={(b) => {
                        add(b);
                        setCartOpen(true);
                      }}
                      showNewBadge
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="simseem-carousel-arrow right"
                  aria-label="Article suivant"
                  disabled={safeOffset >= maxCarouselOffset}
                  onClick={() => setCarouselOffset((v) => Math.min(maxCarouselOffset, v + 1))}
                >
                  <ChevronRight size={28} />
                </button>
              </div>
            )}
          </section>

          <section
            className="simseem-contact-section"
            style={{ backgroundImage: `url("${SIMSEEM_IMAGES.contactBg}")` }}
          >
            <div className="simseem-contact-overlay" />
            <div className="simseem-contact-card">
              <h2>Nous contacter</h2>
              <div className="simseem-contact-socials">
                <SocialLinks instagramUrl={storeSettings.instagram_url} />
              </div>
              <p style={{ margin: "0 0 18px", textAlign: "center", fontSize: 15, lineHeight: 1.6 }}>
                Une question sur un ouvrage ou une commande ? Contactez directement notre équipe par téléphone, WhatsApp ou e-mail.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
                <a href={`tel:${contactPhone.replace(/\s+/g, "")}`} className="simseem-taupe-pill simseem-taupe-pill-lg">
                  Appeler · {contactPhone}
                </a>
                {whatsappDigits && (
                  <a
                    href={`https://wa.me/${whatsappDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="simseem-taupe-pill simseem-taupe-pill-lg"
                  >
                    WhatsApp
                  </a>
                )}
                <a href={`mailto:${contactEmail}`} className="simseem-taupe-pill simseem-taupe-pill-lg">
                  {contactEmail}
                </a>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* 2. À PROPOS (/livres-en-arabe) */}
      {isAbout && (
        <main className="simseem-about-split">
          <div className="simseem-about-photo">
            <Image
              src={SIMSEEM_IMAGES.aboutPhoto}
              alt="Choisir un livre à la librairie Cheikh"
              fill
              sizes="(max-width: 900px) 100vw, 50vw"
              unoptimized
            />
          </div>
          <div className="simseem-about-body">
            <h1>À P R O P O S</h1>
            <p>
              Depuis la création de la librairie CHEIKH en 1930 à ce jour, nous mettons tout en œuvre pour
              satisfaire le client et améliorer son expérience d'achat.
            </p>
            <p>
              Nous avons décidé en 2020 de créer Simseem, un portail ouvert pour mieux se rapprocher de nos
              clients résidant en dehors de Tizi Ouzou.
            </p>
            <p>
              Nous sommes fiers d'être arrivés là où nous en sommes et restons déterminés à faire toujours
              mieux.
            </p>
            <p>Consultez notre galerie d'articles et vivez l'expérience Simseem.</p>
            <div className="simseem-about-contact">
              <p>
                <strong>N° téléphone :</strong>{" "}
                <a href={`tel:${contactPhone.replace(/\s+/g, "")}`}>{contactPhone}</a>
              </p>
              <p>
                <strong>Mail :</strong>{" "}
                <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
              </p>
            </div>
          </div>
        </main>
      )}

      {/* 3. POLITIQUE DE LA BOUTIQUE (/politique-de-la-boutique) */}
      {isPolicy && (
        <main className="simseem-policy-page">
          <section className="simseem-policy-split">
            <div className="simseem-policy-text">
              <h1>La politique de notre magasin</h1>
              <h2>Procédure de commande</h2>
              <p>
                Sélectionnez vos ouvrages et ajoutez-les à votre panier, puis remplissez vos coordonnées de
                livraison. Notre équipe vous contactera par téléphone pour confirmer votre commande avant
                expédition.
              </p>
              <h2>Modalité de paiement</h2>
              <p>
                Le paiement s'effectue uniquement en espèces à la livraison (Cash on Delivery). Les colis sont
                acheminés partout en Algérie par Yalidine Express, en livraison à domicile ou en point relais
                (Stop-Desk).
              </p>
              <h2>Échange et remboursement</h2>
              <p>
                Le remboursement n'est pas disponible. Toutefois, vous pouvez demander l'échange d'un ouvrage
                dans un délai de 24 heures suivant la réception, à condition que le livre soit dans son état
                d'origine. Les frais de livraison restent à la charge du client.
              </p>
            </div>
            <div className="simseem-policy-media">
              <Image
                src={SIMSEEM_IMAGES.policyBooks}
                alt="Livres de la librairie Cheikh"
                fill
                sizes="(max-width: 900px) 100vw, 45vw"
                unoptimized
              />
            </div>
          </section>

          <section className="simseem-tariffs-section">
            <div className="simseem-tariffs-header">
              <div>
                <h2>Tarifs de livraison (Yalidine)</h2>
                <p>
                  Délai estimé : 3 à 5 jours ouvrables. Les tarifs ci-dessous sont indicatifs et confirmés par
                  notre équipe lors de la validation de votre commande.
                </p>
              </div>
              <input
                type="search"
                className="simseem-wilaya-filter"
                placeholder="Filtrer par wilaya (ex: Alger, 15...)"
                value={wilayaFilter}
                onChange={(e) => setWilayaFilter(e.target.value)}
              />
            </div>

            <div className="simseem-tariffs-table-wrap">
              <table className="simseem-tariffs-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Wilaya</th>
                    <th>À domicile</th>
                    <th>Stop-Desk</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredWilayas.map((w) => (
                    <tr key={w.code}>
                      <td>{w.code}</td>
                      <td>{w.name}</td>
                      <td>{w.domicile.toLocaleString("fr-FR")} DA</td>
                      <td>{w.stopDesk.toLocaleString("fr-FR")} DA</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      )}

      {/* 4. SEARCH RESULTS (/search) */}
      {isSearch && (
        <main className="simseem-search-page">
          <h1>Résultats de recherche</h1>

          <form
            className="simseem-search-page-form"
            onSubmit={(e) => {
              e.preventDefault();
              const trimmedSearch = searchInput.trim();
              setSearchDraft(null);
              router.push(trimmedSearch ? `/search?q=${encodeURIComponent(trimmedSearch)}` : "/search");
            }}
          >
            <Search size={18} className="search-page-icon" />
            <input
              type="text"
              placeholder="Rechercher un livre, un auteur ou une page..."
              value={searchInput}
              onChange={(e) => setSearchDraft(e.target.value)}
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Effacer la recherche"
                className="search-clear-btn"
                onClick={() => {
                  setSearchDraft("");
                  router.push("/search");
                }}
              >
                <X size={16} />
              </button>
            )}
            <button type="submit" className="search-submit-pill">
              Rechercher
            </button>
          </form>

          <div className="simseem-search-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === "all"}
              className={searchTab === "all" ? "is-active" : ""}
              onClick={() => setSearchTab("all")}
            >
              Tout ({filteredProducts.length + searchMatchingPages.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === "products"}
              className={searchTab === "products" ? "is-active" : ""}
              onClick={() => setSearchTab("products")}
            >
              Articles ({filteredProducts.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === "pages"}
              className={searchTab === "pages" ? "is-active" : ""}
              onClick={() => setSearchTab("pages")}
            >
              Autres pages ({searchMatchingPages.length})
            </button>
          </div>

          {(searchTab === "all" || searchTab === "products") && (
            <section className="simseem-search-group">
              <div className="simseem-search-group-head">
                <h2>Articles ({filteredProducts.length})</h2>
                {searchTab === "all" && filteredProducts.length > 6 && (
                  <button type="button" className="simseem-text-btn" onClick={() => setSearchTab("products")}>
                    Tout afficher
                  </button>
                )}
              </div>
              {filteredProducts.length === 0 ? (
                <p className="catalog-message">Aucun article ne correspond à votre recherche.</p>
              ) : (
                <div className="simseem-grid-3">
                  {(searchTab === "all" ? filteredProducts.slice(0, 6) : filteredProducts).map((book) => (
                    <BookCard
                      key={book.id}
                      book={book}
                      onQuick={(b) => {
                        setQuick(b);
                        setQuickQty(1);
                      }}
                      add={(b) => {
                        add(b);
                        setCartOpen(true);
                      }}
                      showAddButton
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {(searchTab === "all" || searchTab === "pages") && (
            <section className="simseem-search-group">
              <h2>Autres pages ({searchMatchingPages.length})</h2>
              {searchMatchingPages.length === 0 ? (
                <p className="catalog-message">Aucune page trouvée.</p>
              ) : (
                <div className="simseem-pages-list">
                  {searchMatchingPages.map((entry) => (
                    <Link key={entry.path} href={entry.path} className="simseem-page-result">
                      <h3>{entry.title}</h3>
                      <p>{entry.snippet}</p>
                      <span>{entry.path}</span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
      )}

      {/* 5. CART PAGE (/cart-page) */}
      {isCartPage && (
        <main className="simseem-cart-page">
          <div className="simseem-cart-page-grid">
            <section className="simseem-cart-col">
              <h1>Mon panier</h1>
              <div className="simseem-divider" />

              {cartProducts.length === 0 ? (
                <div className="simseem-empty-cart-page">
                  <p>Le panier est vide</p>
                  <Link href="/catalogue">Continuer à parcourir le site</Link>
                </div>
              ) : (
                <>
                  <div className="simseem-cart-page-list">
                    {cartProducts.map(({ line, book }) => (
                      <div key={book.id} className="simseem-cart-page-row">
                        <Link
                          href={`/product-page/${book.slug || productSlug(book.title)}`}
                          className="simseem-cart-page-thumb"
                        >
                          <Cover book={book} />
                        </Link>
                        <div className="simseem-cart-page-info">
                          <Link href={`/product-page/${book.slug || productSlug(book.title)}`}>
                            <strong>{book.title}</strong>
                          </Link>
                          <span className="simseem-unit-price">{money(book.price)}</span>
                          {book.stock_quantity === null ? (
                            <small className="cart-stock-error">Stock à confirmer</small>
                          ) : (
                            line.quantity > book.stock_quantity && (
                              <small className="cart-stock-error">
                                Stock disponible : {book.stock_quantity}
                              </small>
                            )
                          )}
                        </div>
                        <div className="simseem-qty-stepper">
                          <button
                            type="button"
                            aria-label="Diminuer la quantité"
                            onClick={() => setQty(book.id, line.quantity - 1)}
                          >
                            <Minus size={14} />
                          </button>
                          <span>{line.quantity}</span>
                          <button
                            type="button"
                            aria-label="Augmenter la quantité"
                            disabled={
                              book.stock_quantity === null ||
                              line.quantity >= book.stock_quantity ||
                              line.quantity >= 100
                            }
                            onClick={() => setQty(book.id, line.quantity + 1)}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                        <div className="simseem-line-total">
                          {money((book.price ?? 0) * line.quantity)}
                        </div>
                        <button
                          type="button"
                          className="simseem-trash-btn"
                          aria-label="Retirer du panier"
                          onClick={() => setQty(book.id, 0)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="simseem-cart-extras">
                    <button
                      type="button"
                      className="simseem-extra-toggle"
                      onClick={() => setPromoOpen((v) => !v)}
                    >
                      <Tag size={15} /> Saisir un code promo
                    </button>
                    {promoOpen && (
                      <div className="simseem-promo-row">
                        <input
                          type="text"
                          placeholder="Code promo"
                          value={promoCode}
                          onChange={(e) => setPromoCode(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={promoLoading || !promoCode.trim()}
                          onClick={async () => {
                            const trimmedCode = promoCode.trim().toUpperCase();
                            if (!trimmedCode) return;
                            setPromoLoading(true);
                            setPromoMsg("");
                            try {
                              const res = await fetch("/api/promotions/validate", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ code: trimmedCode, subtotal: cartSubtotal }),
                              });
                              const body = await res.json();
                              if (!res.ok) {
                                setAppliedPromo(null);
                                setPromoMsg(body.error || "Code promo invalide.");
                              } else {
                                setAppliedPromo({
                                  code: body.code,
                                  name: body.name,
                                  discountAmount: Number(body.discountAmount || 0),
                                });
                                setPromoMsg(`Code ${body.code} appliqué (-${money(body.discountAmount)}).`);
                              }
                            } catch {
                              setAppliedPromo(null);
                              setPromoMsg("Vérification du code promo impossible pour le moment.");
                            } finally {
                              setPromoLoading(false);
                            }
                          }}
                        >
                          {promoLoading ? "..." : "Appliquer"}
                        </button>
                      </div>
                    )}
                    {promoMsg && <small className="simseem-promo-note">{promoMsg}</small>}

                    <button
                      type="button"
                      className="simseem-extra-toggle"
                      onClick={() => setNoteOpen((v) => !v)}
                    >
                      <FileText size={15} /> Ajouter une note
                    </button>
                    {noteOpen && (
                      <textarea
                        rows={3}
                        className="simseem-cart-note-input"
                        placeholder="Instructions de livraison, horaires d'appel..."
                        value={cartNote}
                        onChange={(e) => setCartNote(e.target.value)}
                      />
                    )}
                  </div>
                </>
              )}
            </section>

            {cartProducts.length > 0 && (
              <aside className="simseem-order-summary">
                <h2>Résumé de la commande</h2>
                <div className="simseem-divider" />

                <div className="simseem-summary-line">
                  <span>Sous-total</span>
                  <strong>{money(cartSubtotal)}</strong>
                </div>

                <div className="simseem-shipping-estimator">
                  <label>
                    Livraison (Algérie — Yalidine)
                    <select
                      value={selectedWilayaCode}
                      onChange={(e) => setSelectedWilayaCode(e.target.value)}
                    >
                      {activeTariffs.map((w) => (
                        <option key={w.code} value={w.code}>
                          {w.code} - {w.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="simseem-delivery-modes">
                    <label>
                      <input
                        type="radio"
                        name="deliveryMode"
                        checked={deliveryMode === "domicile"}
                        onChange={() => setDeliveryMode("domicile")}
                      />
                      Domicile ({selectedWilaya.domicile} DA)
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="deliveryMode"
                        checked={deliveryMode === "stopDesk"}
                        onChange={() => setDeliveryMode("stopDesk")}
                      />
                      Stop-Desk ({selectedWilaya.stopDesk} DA)
                    </label>
                  </div>
                  <small>Délai estimé : 3-5 jours ouvrables (confirmé par la librairie)</small>
                </div>

                {appliedPromo && (
                  <div className="simseem-summary-line">
                    <span>Remise ({appliedPromo.code})</span>
                    <span>-{money(appliedPromo.discountAmount)}</span>
                  </div>
                )}

                <div className="simseem-summary-line">
                  <span>Livraison estimée</span>
                  <span>{money(estimatedShipping)}</span>
                </div>

                <div className="simseem-divider" />

                <div className="simseem-summary-total">
                  <span>Total estimé</span>
                  <strong>{money(Math.max(0, cartSubtotal - (appliedPromo?.discountAmount ?? 0)) + estimatedShipping)}</strong>
                </div>
                <small className="simseem-tax-note">
                  Taxe incluse · Paiement en espèces à la réception
                </small>

                <button
                  type="button"
                  className="simseem-teal-pill full-width"
                  disabled={!cartValid}
                  onClick={openCheckoutModal}
                >
                  Commander
                </button>

                <div className="simseem-secure-note">
                  <Lock size={14} /> Paiement sécurisé à la livraison
                </div>
              </aside>
            )}
          </div>
        </main>
      )}

      {/* 6. PRODUCT DETAIL PAGE (/product-page/<slug>) */}
      {isProduct && (
        <main className="simseem-product-page">
          {activeBook ? (
            <>
              <div className="simseem-product-topbar">
                <div className="simseem-breadcrumbs">
                  <Link href="/">Accueil</Link>
                  <span>/</span>
                  <Link href="/catalogue">Catalogue</Link>
                  <span>/</span>
                  <span>{activeBook.title}</span>
                </div>
                <div className="simseem-prev-next">
                  {prevBook ? (
                    <Link href={`/product-page/${prevBook.slug || productSlug(prevBook.title)}`}>
                      ‹ Précédent
                    </Link>
                  ) : (
                    <span className="is-disabled">‹ Précédent</span>
                  )}
                  <span>|</span>
                  {nextBook ? (
                    <Link href={`/product-page/${nextBook.slug || productSlug(nextBook.title)}`}>
                      Suivant ›
                    </Link>
                  ) : (
                    <span className="is-disabled">Suivant ›</span>
                  )}
                </div>
              </div>

              <div className="simseem-product-grid">
                <div className="simseem-product-left">
                  <div className="simseem-product-cover-box">
                    <Cover book={activeBook} />
                  </div>
                  {activeBook.description && (
                    <div className="simseem-product-synopsis">
                      <p>{activeBook.description}</p>
                    </div>
                  )}
                </div>

                <div className="simseem-product-right">
                  {activeBook.is_demo && (
                    <span className="simseem-badge inline-badge">DÉMO · EXEMPLE FICTIF</span>
                  )}
                  <h1>{activeBook.title}</h1>
                  {activeBook.author && <p className="simseem-product-author">{activeBook.author}</p>}
                  <div className="simseem-product-price">{money(activeBook.price)}</div>

                  {isBookInStock(activeBook) ? (
                    <div className="simseem-product-buy">
                      <div className="simseem-qty-block">
                        <span>Quantité</span>
                        <div className="simseem-qty-stepper">
                          <button
                            type="button"
                            aria-label="Diminuer la quantité"
                            onClick={() => setDetailQuantity((q) => Math.max(1, q - 1))}
                          >
                            <Minus size={14} />
                          </button>
                          <span>{Math.min(detailQuantity, activeBook.stock_quantity!, 100)}</span>
                          <button
                            type="button"
                            aria-label="Augmenter la quantité"
                            onClick={() =>
                              setDetailQuantity((q) =>
                                Math.min(activeBook.stock_quantity!, 100, q + 1)
                              )
                            }
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="simseem-product-ctas">
                        <button
                          type="button"
                          className="simseem-teal-pill full-width"
                          onClick={() => {
                            add(activeBook, detailQuantity);
                            setCartOpen(true);
                          }}
                        >
                          Ajouter au panier
                        </button>
                        <button
                          type="button"
                          className="simseem-dark-pill full-width"
                          onClick={() => {
                            add(activeBook, detailQuantity);
                            openCheckoutModal();
                          }}
                        >
                          Commander et payer
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="simseem-out-stock-box">{getAvailabilityLabel(activeBook)}</p>
                  )}

                  <div className="simseem-meta-accordions">
                    {activeBook.isbn && (
                      <details open>
                        <summary>ISBN :</summary>
                        <p>{activeBook.isbn}</p>
                      </details>
                    )}
                    {activeBook.publication_date && (
                      <details open>
                        <summary>Date de parution :</summary>
                        <p>{activeBook.publication_date}</p>
                      </details>
                    )}
                    {activeBook.page_count && (
                      <details open>
                        <summary>Nombre de pages :</summary>
                        <p>{activeBook.page_count}</p>
                      </details>
                    )}
                    {activeBook.publisher && (
                      <details open>
                        <summary>Édition :</summary>
                        <p>{activeBook.publisher}</p>
                      </details>
                    )}
                    <details>
                      <summary>Livraison & paiement :</summary>
                      <p>
                        Livraison Yalidine partout en Algérie (domicile ou stop-desk). Paiement en
                        espèces à la réception.
                      </p>
                    </details>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="catalog-message">
              <h1>Livre introuvable</h1>
              <p>Ce titre n'est pas disponible dans le catalogue actuel.</p>
              <Link href="/catalogue" className="simseem-text-btn">
                Revenir au catalogue
              </Link>
            </div>
          )}
        </main>
      )}

      {/* 7. CATALOGUE (/catalogue), NOUVEAUTÉS (/nouveaut-s), & CATEGORY PAGES */}
      {!isHome && !isAbout && !isPolicy && !isProduct && !isSearch && !isCartPage && (
        <main className="simseem-listing-page">
          <div className="simseem-listing-header">
            <div className="simseem-breadcrumbs">
              <Link href="/">Accueil</Link>
              <span>/</span>
              <span>{listingTitle}</span>
            </div>
            <h1>{listingTitle}</h1>
          </div>

          {isCatalogue && !categorySlug ? (
            /* Catalogue: 6-column full-width grid + "Voir plus" button */
            <section className="simseem-catalogue-full">
              <div className="simseem-collection-strip">
                {COLLECTION_ROUTES.slice(0, 10).map((col) => (
                  <Link key={col.slug} href={`/${col.slug}`} className="simseem-collection-chip">
                    {col.title}
                  </Link>
                ))}
              </div>
              {catalogError ? (
                <p className="catalog-message" role="status">
                  {catalogError}
                </p>
              ) : filteredProducts.length === 0 ? (
                <p className="catalog-message">Il n'y a aucun article à afficher pour le moment.</p>
              ) : (
                <>
                  <div className="simseem-grid-6">
                    {filteredProducts.slice(0, catalogueLimit).map((book) => (
                      <BookCard
                        key={book.id}
                        book={book}
                        onQuick={(b) => {
                          setQuick(b);
                          setQuickQty(1);
                        }}
                        add={(b) => {
                          add(b);
                          setCartOpen(true);
                        }}
                      />
                    ))}
                  </div>
                  {filteredProducts.length > catalogueLimit && (
                    <div className="simseem-load-more">
                      <button
                        type="button"
                        className="simseem-outline-pill"
                        onClick={() => setCatalogueLimit((n) => n + 18)}
                      >
                        Voir plus
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          ) : isNew ? (
            /* Nouveautés: 6-column grid + Trier par + numbered pagination */
            <section className="simseem-catalogue-full">
              <div className="simseem-toolbar">
                <span>{filteredProducts.length} articles</span>
                <label className="simseem-sort">
                  Trier par
                  <select value={sort} onChange={(e) => setSort(e.target.value)}>
                    <option value="recent">Plus récent</option>
                    <option value="price-asc">Prix (bas à élevé)</option>
                    <option value="price-desc">Prix (élevé à bas)</option>
                    <option value="name-asc">Nom (A-Z)</option>
                    <option value="name-desc">Nom (Z-A)</option>
                  </select>
                </label>
              </div>

              {catalogError ? (
                <p className="catalog-message" role="status">
                  {catalogError}
                </p>
              ) : paginatedProducts.length === 0 ? (
                <p className="catalog-message">Il n'y a aucun article à afficher pour le moment.</p>
              ) : (
                <div className="simseem-grid-6">
                  {paginatedProducts.map((book) => (
                    <BookCard
                      key={book.id}
                      book={book}
                      onQuick={(b) => {
                        setQuick(b);
                        setQuickQty(1);
                      }}
                      add={(b) => {
                        add(b);
                        setCartOpen(true);
                      }}
                      showNewBadge
                    />
                  ))}
                </div>
              )}

              {pageCount > 1 && (
                <div className="simseem-pagination">
                  {Array.from({ length: pageCount }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      className={safePage === i + 1 ? "is-current" : ""}
                      onClick={() => {
                        setPage(i + 1);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              )}
            </section>
          ) : (
            /* Category / Filtered Collection: Left sidebar + 5-column grid + pagination */
            <div className="simseem-category-layout">
              <aside className="simseem-sidebar">
                <h2>Filtrer par</h2>

                <div className="simseem-filter-group">
                  <button
                    type="button"
                    className="simseem-filter-toggle"
                    onClick={() => setCatSectionOpen((v) => !v)}
                  >
                    <span>Catégorie</span>
                    <ChevronDown size={15} className={catSectionOpen ? "rot" : ""} />
                  </button>
                  {catSectionOpen && (
                    <div className="simseem-filter-links">
                      <Link href="/catalogue">Tout</Link>
                      <Link href="/nouveaut-s">Nouveautés</Link>
                      {categories.length > 0
                        ? categories.map((cat) => (
                            <Link
                              key={cat.id}
                              href={`/catalogue?category=${encodeURIComponent(cat.slug)}`}
                              className={selectedCategory?.id === cat.id ? "is-active" : ""}
                            >
                              {cat.name}
                            </Link>
                          ))
                        : COLLECTION_ROUTES.map((col) => (
                            <Link
                              key={col.slug}
                              href={`/${col.slug}`}
                              className={activeCollection?.slug === col.slug ? "is-active" : ""}
                            >
                              {col.title}
                            </Link>
                          ))}
                    </div>
                  )}
                </div>

                <div className="simseem-filter-group">
                  <button
                    type="button"
                    className="simseem-filter-toggle"
                    onClick={() => setPriceSectionOpen((v) => !v)}
                  >
                    <span>Prix (DZD)</span>
                    <ChevronDown size={15} className={priceSectionOpen ? "rot" : ""} />
                  </button>
                  {priceSectionOpen && (
                    <div className="simseem-price-filter">
                      <input
                        type="number"
                        min={0}
                        placeholder="Min (DA)"
                        value={minPrice}
                        onChange={(e) => {
                          setMinPrice(e.target.value);
                          setPage(1);
                        }}
                      />
                      <input
                        type="number"
                        min={0}
                        placeholder="Max (DA)"
                        value={maxPrice}
                        onChange={(e) => {
                          setMaxPrice(e.target.value);
                          setPage(1);
                        }}
                      />
                      <select
                        aria-label="Disponibilité"
                        value={availabilityFilter}
                        onChange={(e) => {
                          setAvailabilityFilter(e.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="Tout">Toutes disponibilités</option>
                        <option value="En stock">En stock uniquement</option>
                      </select>
                    </div>
                  )}
                </div>
              </aside>

              <section className="simseem-category-results">
                <div className="simseem-toolbar">
                  <span>{filteredProducts.length} articles</span>
                  <label className="simseem-sort">
                    Trier par
                    <select value={sort} onChange={(e) => setSort(e.target.value)}>
                      <option value="recent">Plus récent</option>
                      <option value="price-asc">Prix (bas à élevé)</option>
                      <option value="price-desc">Prix (élevé à bas)</option>
                      <option value="name-asc">Nom (A-Z)</option>
                      <option value="name-desc">Nom (Z-A)</option>
                    </select>
                  </label>
                </div>

                {catalogError ? (
                  <p className="catalog-message" role="status">
                    {catalogError}
                  </p>
                ) : paginatedProducts.length === 0 ? (
                  <p className="catalog-message">
                    Il n'y a aucun article à afficher pour le moment.
                  </p>
                ) : (
                  <div className="simseem-grid-5">
                    {paginatedProducts.map((book) => (
                      <BookCard
                        key={book.id}
                        book={book}
                        onQuick={(b) => {
                          setQuick(b);
                          setQuickQty(1);
                        }}
                        add={(b) => {
                          add(b);
                          setCartOpen(true);
                        }}
                        showAddButton
                      />
                    ))}
                  </div>
                )}

                {pageCount > 1 && (
                  <div className="simseem-pagination">
                    {Array.from({ length: pageCount }, (_, i) => (
                      <button
                        key={i}
                        type="button"
                        className={safePage === i + 1 ? "is-current" : ""}
                        onClick={() => {
                          setPage(i + 1);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      )}

      <Footer storeName={storeName} contactPhone={contactPhone} contactEmail={contactEmail} />

      {/* 8. QUICK VIEW MODAL (Aperçu rapide) */}
      {quick && (
        <div className="modal-shade" onClick={() => setQuick(null)}>
          <section className="simseem-quick-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              onClick={() => setQuick(null)}
              aria-label="Fermer"
            >
              <X size={20} />
            </button>
            <div className="simseem-quick-cover">
              <Cover book={quick} />
            </div>
            <div className="simseem-quick-info">
              <h2>{quick.title}</h2>
              {quick.author && <p className="simseem-quick-author">{quick.author}</p>}
              <div className="simseem-quick-price">{money(quick.price)}</div>

              {isBookInStock(quick) ? (
                <>
                  <div className="simseem-qty-block">
                    <span>Quantité</span>
                    <div className="simseem-qty-stepper">
                      <button
                        type="button"
                        aria-label="Diminuer la quantité"
                        onClick={() => setQuickQty((q) => Math.max(1, q - 1))}
                      >
                        <Minus size={14} />
                      </button>
                      <span>{Math.min(quickQty, quick.stock_quantity!, 100)}</span>
                      <button
                        type="button"
                        aria-label="Augmenter la quantité"
                        onClick={() =>
                          setQuickQty((q) => Math.min(quick.stock_quantity!, 100, q + 1))
                        }
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="simseem-teal-pill full-width"
                    onClick={() => {
                      add(quick, quickQty);
                      setQuick(null);
                      setCartOpen(true);
                    }}
                  >
                    Ajouter au panier
                  </button>
                </>
              ) : (
                <p className="simseem-out-stock-box">{getAvailabilityLabel(quick)}</p>
              )}

              <Link
                className="simseem-quick-details-link"
                href={`/product-page/${quick.slug || productSlug(quick.title)}`}
                onClick={() => setQuick(null)}
              >
                Voir plus de détails
              </Link>
            </div>
          </section>
        </div>
      )}

      {/* 9. CART DRAWER (Panier latéral) */}
      {cartOpen && (
        <div
          className="cart-shade"
          onClick={() => {
            setCartOpen(false);
            setConfirmation(null);
          }}
        >
          <aside className="simseem-cart-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="simseem-drawer-head">
              <h2>
                Panier ({cartCount} {cartCount > 1 ? "articles" : "article"})
              </h2>
              <button
                type="button"
                aria-label="Fermer le panier"
                onClick={() => {
                  setCartOpen(false);
                  setConfirmation(null);
                }}
              >
                <X size={20} />
              </button>
            </div>

            {confirmation ? (
              <div className="simseem-drawer-body">
                <div className="checkout-confirmation">
                  <span className="confirmation-check">✓</span>
                  <h3>Commande enregistrée</h3>
                  <p>{confirmation.message}</p>
                  <strong>Total des livres : {money(confirmation.total)}</strong>
                  <p>Les frais de livraison seront confirmés séparément par notre équipe.</p>
                  <button
                    type="button"
                    className="simseem-teal-pill full-width"
                    onClick={() => {
                      setConfirmation(null);
                      setCartOpen(false);
                    }}
                  >
                    Continuer mes achats
                  </button>
                </div>
              </div>
            ) : cartProducts.length > 0 ? (
              <>
                <div className="simseem-drawer-items">
                  {cartProducts.map(({ line, book }) => (
                    <div className="simseem-drawer-item" key={book.id}>
                      <div className="simseem-drawer-thumb">
                        <Cover book={book} />
                      </div>
                      <div className="simseem-drawer-copy">
                        <div className="simseem-drawer-item-top">
                          <strong>{book.title}</strong>
                          <button
                            type="button"
                            aria-label="Retirer du panier"
                            onClick={() => setQty(book.id, 0)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                        <span className="simseem-drawer-price">{money(book.price)}</span>
                        <div className="simseem-drawer-bottom">
                          <div className="simseem-qty-stepper sm">
                            <button
                              type="button"
                              aria-label="Diminuer la quantité"
                              onClick={() => setQty(book.id, line.quantity - 1)}
                            >
                              <Minus size={12} />
                            </button>
                            <span>{line.quantity}</span>
                            <button
                              type="button"
                              aria-label="Augmenter la quantité"
                              disabled={
                                book.stock_quantity === null ||
                                line.quantity >= book.stock_quantity ||
                                line.quantity >= 100
                              }
                              onClick={() => setQty(book.id, line.quantity + 1)}
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                          <strong>{money((book.price ?? 0) * line.quantity)}</strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="simseem-drawer-foot">
                  <div className="simseem-drawer-total">
                    <span>Total estimé</span>
                    <strong>{money(cartSubtotal)}</strong>
                  </div>
                  <Link
                    href="/cart-page"
                    className="simseem-teal-pill full-width"
                    onClick={() => setCartOpen(false)}
                  >
                    Voir le panier
                  </Link>
                  <button
                    type="button"
                    className="simseem-dark-pill full-width"
                    disabled={!cartValid}
                    onClick={openCheckoutModal}
                  >
                    Commander
                  </button>
                </div>
              </>
            ) : (
              <div className="simseem-drawer-empty">
                <p>Le panier est vide.</p>
                <button
                  type="button"
                  className="simseem-text-btn"
                  onClick={() => setCartOpen(false)}
                >
                  Continuer à parcourir le site
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* 10. FULL-SCREEN SIMSEEM PAIEMENT CHECKOUT */}
      {checkoutOpen && (
        <div className="simseem-pay-overlay" role="dialog" aria-modal="true" aria-label="Simseem Paiement">
          <header className="simseem-pay-header">
            <div className="simseem-pay-header-inner">
              <div className="simseem-pay-brand">
                <strong>SIMSEEM</strong>
                <span>PAIEMENT</span>
              </div>
              <button
                type="button"
                className="simseem-pay-back"
                disabled={submitting}
                onClick={() => setCheckoutOpen(false)}
              >
                Continuer à parcourir le site
              </button>
            </div>
          </header>

          <div className="simseem-pay-body">
            <div className="simseem-pay-left">
              <form onSubmit={form.handleSubmit(placeOrder)} noValidate>
                {/* STEP 1 */}
                <section className="simseem-pay-step">
                  <div className="simseem-pay-step-head">
                    <h2>Coordonnées du client</h2>
                    {checkoutStep > 1 && (
                      <button
                        type="button"
                        className="simseem-pay-edit-link"
                        onClick={() => setCheckoutStep(1)}
                      >
                        Modifier
                      </button>
                    )}
                  </div>

                  {checkoutStep === 1 ? (
                    <div className="simseem-pay-fields">
                      <label className="simseem-pay-field">
                        <span>E-mail *</span>
                        <input
                          type="email"
                          autoComplete="email"
                          value={payEmail}
                          onChange={(e) => setPayEmail(e.target.value)}
                        />
                      </label>

                      <div className="simseem-pay-row-2">
                        <label className="simseem-pay-field">
                          <span>Prénom *</span>
                          <input
                            autoComplete="given-name"
                            value={payFirstName}
                            onChange={(e) => setPayFirstName(e.target.value)}
                          />
                        </label>
                        <label className="simseem-pay-field">
                          <span>Nom de famille *</span>
                          <input
                            autoComplete="family-name"
                            value={payLastName}
                            onChange={(e) => setPayLastName(e.target.value)}
                          />
                        </label>
                      </div>
                      {form.formState.errors.fullName && (
                        <small className="simseem-pay-err">{form.formState.errors.fullName.message}</small>
                      )}

                      <label className="simseem-pay-field">
                        <span>Téléphone *</span>
                        <div className="simseem-pay-phone-wrap">
                          <span className="simseem-pay-flag" aria-hidden="true">🇩🇿 +213</span>
                          <input
                            autoComplete="tel"
                            inputMode="tel"
                            placeholder="0552 84 67 43"
                            {...form.register("phone")}
                          />
                        </div>
                        {form.formState.errors.phone && (
                          <small className="simseem-pay-err">{form.formState.errors.phone.message}</small>
                        )}
                      </label>

                      <h3 className="simseem-pay-subhead">Informations de livraison</h3>

                      <div className="simseem-pay-row-2">
                        <label className="simseem-pay-field">
                          <span>Pays/Région *</span>
                          <select defaultValue="Algérie">
                            <option value="Algérie">Algérie</option>
                          </select>
                        </label>
                        <label className="simseem-pay-field">
                          <span>Wilaya *</span>
                          <select
                            data-testid="checkout-wilaya"
                            value={selectedWilayaCode}
                            onChange={(e) => handlePayWilayaChange(e.target.value)}
                          >
                            {WILAYAS_69.map((w) => (
                              <option key={w.code} value={w.code}>
                                {w.code} - {w.name_fr}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <label className="simseem-pay-field">
                        <span>Adresse *</span>
                        <input
                          autoComplete="street-address"
                          placeholder="Rue, bâtiment, quartier..."
                          {...form.register("deliveryAddress")}
                        />
                        <small className="simseem-pay-slot">
                          {form.formState.errors.deliveryAddress?.message || ""}
                        </small>
                      </label>

                      <div className="simseem-pay-row-2">
                        <div className="simseem-pay-field">
                          <div className="simseem-pay-label-row">
                            <span>Ville / Commune *</span>
                            {payCommunes.length > 0 && payCommuneId === "__manual__" && (
                              <button
                                type="button"
                                className="simseem-pay-inline-switch"
                                onClick={() => handlePayCommuneChange("")}
                              >
                                Liste
                              </button>
                            )}
                          </div>
                          {payCommunes.length > 0 && payCommuneId !== "__manual__" ? (
                            <select
                              data-testid="checkout-commune"
                              value={payCommuneId}
                              onChange={(e) => handlePayCommuneChange(e.target.value)}
                            >
                              <option value="">Sélectionner une commune…</option>
                              {payCommunes.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name_fr}
                                </option>
                              ))}
                              <option value="__manual__">Autre commune…</option>
                            </select>
                          ) : (
                            <input
                              data-testid="checkout-commune"
                              autoComplete="address-level2"
                              placeholder="Nom de votre commune"
                              {...form.register("commune")}
                            />
                          )}
                          <small className="simseem-pay-slot">
                            {form.formState.errors.commune?.message || ""}
                          </small>
                        </div>

                        <label className="simseem-pay-field">
                          <span>Code Postal *</span>
                          {payVerifiedPostals.length > 1 ? (
                            <select
                              data-testid="checkout-postal"
                              value={payPostalCode}
                              onChange={(e) => {
                                const code = e.target.value;
                                setPayPostalCode(code);
                                const matched = payVerifiedPostals.find((p) => p.code === code);
                                setPayLocalityId(matched?.locality_id ?? "");
                                setPayPostalSource(code ? "verified_selected" : null);
                                setCheckoutError("");
                              }}
                            >
                              <option value="">Sélectionner le code postal…</option>
                              {payVerifiedPostals.map((p) => {
                                const loc = VERIFIED_LOCALITIES.find((l) => l.id === p.locality_id);
                                return (
                                  <option key={p.code} value={p.code}>
                                    {p.code} — {loc ? loc.name_fr : p.notes}
                                  </option>
                                );
                              })}
                            </select>
                          ) : (
                            <input
                              data-testid="checkout-postal"
                              autoComplete="postal-code"
                              inputMode="numeric"
                              maxLength={5}
                              required
                              placeholder="Ex : 15000"
                              value={payPostalCode}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, "").slice(0, 5);
                                setPayPostalCode(val);
                                setPayPostalSource(val ? "customer_manual" : null);
                                setCheckoutError("");
                              }}
                            />
                          )}
                          <small
                            className={`simseem-pay-slot ${
                              payPostalSource === "verified_autofill" || payPostalSource === "verified_selected"
                                ? "is-verified"
                                : "is-muted"
                            }`}
                          >
                            {payPostalSource === "verified_autofill"
                              ? "Code postal vérifié"
                              : payPostalSource === "verified_selected"
                                ? "Code postal sélectionné"
                                : payVerifiedPostals.length > 1
                                  ? "Choisissez votre code postal"
                                  : "Requis (5 chiffres)"}
                          </small>
                        </label>
                      </div>

                      <div className="simseem-pay-err-slot" role="alert">
                        {checkoutError}
                      </div>

                      <button
                        type="button"
                        data-testid="checkout-continue"
                        className="simseem-pay-black-btn"
                        onClick={advanceFromStep1}
                      >
                        Continuer
                      </button>
                    </div>
                  ) : (
                    <p className="simseem-pay-collapsed-summary">
                      {`${payFirstName} ${payLastName}`.trim()} · {form.getValues("phone")} · {selectedWilaya.name},{" "}
                      {form.getValues("commune")}
                    </p>
                  )}
                </section>

                {/* STEP 2 */}
                <section className={`simseem-pay-step ${checkoutStep < 2 ? "is-muted" : ""}`}>
                  <div className="simseem-pay-step-head">
                    <h2>Mode de livraison</h2>
                    {checkoutStep > 2 && (
                      <button
                        type="button"
                        className="simseem-pay-edit-link"
                        onClick={() => setCheckoutStep(2)}
                      >
                        Modifier
                      </button>
                    )}
                  </div>

                  {checkoutStep === 2 && (
                    <div className="simseem-pay-fields">
                      <label className={`simseem-pay-radio-card ${deliveryMode === "domicile" ? "is-selected" : ""}`}>
                        <div>
                          <input
                            type="radio"
                            name="payDeliveryMode"
                            checked={deliveryMode === "domicile"}
                            onChange={() => setDeliveryMode("domicile")}
                          />
                          <div>
                            <strong>Livraison à domicile — Yalidine ({selectedWilaya.name})</strong>
                            <small>3-5 jours ouvrables</small>
                          </div>
                        </div>
                        <strong>{money(selectedWilaya.domicile)}</strong>
                      </label>

                      <label className={`simseem-pay-radio-card ${deliveryMode === "stopDesk" ? "is-selected" : ""}`}>
                        <div>
                          <input
                            type="radio"
                            name="payDeliveryMode"
                            checked={deliveryMode === "stopDesk"}
                            onChange={() => setDeliveryMode("stopDesk")}
                          />
                          <div>
                            <strong>Point relais Stop-Desk — Yalidine ({selectedWilaya.name})</strong>
                            <small>Retrait en agence Yalidine</small>
                          </div>
                        </div>
                        <strong>{money(selectedWilaya.stopDesk)}</strong>
                      </label>

                      <label className="simseem-pay-field">
                        <span>Notes de livraison (facultatif)</span>
                        <input placeholder="Horaires d'appel, repère..." {...form.register("notes")} />
                      </label>

                      <button
                        type="button"
                        className="simseem-pay-black-btn"
                        onClick={() => setCheckoutStep(3)}
                      >
                        Continuer
                      </button>
                    </div>
                  )}

                  {checkoutStep > 2 && (
                    <p className="simseem-pay-collapsed-summary">
                      Yalidine {deliveryMode === "domicile" ? "À domicile" : "Stop-Desk"} · {money(estimatedShipping)}
                    </p>
                  )}
                </section>

                {/* STEP 3 */}
                <section className={`simseem-pay-step ${checkoutStep < 3 ? "is-muted" : ""}`}>
                  <div className="simseem-pay-step-head">
                    <h2>Paiement</h2>
                  </div>

                  {checkoutStep === 3 && (
                    <div className="simseem-pay-fields">
                      <div className="simseem-pay-radio-card is-selected">
                        <div>
                          <input type="radio" checked readOnly />
                          <div>
                            <strong>Paiement à la livraison (COD)</strong>
                            <small>Réglez en espèces au livreur lors de la réception de votre commande.</small>
                          </div>
                        </div>
                      </div>

                      {checkoutError && (
                        <p className="simseem-pay-err" role="alert">
                          {checkoutError}
                        </p>
                      )}

                      <button
                        type="submit"
                        className="simseem-pay-black-btn"
                        disabled={submitting || !cartValid}
                      >
                        {submitting ? (
                          <>
                            <LoaderCircle className="spin" size={16} /> Enregistrement…
                          </>
                        ) : (
                          `Commander et payer · ${money(cartSubtotal + estimatedShipping)}`
                        )}
                      </button>
                    </div>
                  )}
                </section>
              </form>
            </div>

            <aside className="simseem-pay-right">
              <div className="simseem-pay-summary-sticky">
                <h3>
                  Résumé de la commande ({cartCount} {cartCount > 1 ? "articles" : "article"})
                </h3>

                <div className="simseem-pay-items">
                  {cartProducts.map(({ line, book }) => (
                    <div key={book.id} className="simseem-pay-item">
                      <div className="simseem-pay-thumb">
                        <Cover book={book} />
                        <span className="simseem-pay-qty-badge">{line.quantity}</span>
                      </div>
                      <div className="simseem-pay-item-title">{book.title}</div>
                      <div className="simseem-pay-item-price">
                        {money((book.price ?? 0) * line.quantity)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="simseem-pay-promo-box">
                  <button
                    type="button"
                    className="simseem-pay-promo-btn"
                    onClick={() => setPromoOpen((v) => !v)}
                  >
                    <Tag size={15} />
                    <span>Saisir un code promo</span>
                  </button>
                  {promoOpen && (
                    <div className="simseem-promo-row" style={{ marginTop: 10 }}>
                      <input
                        type="text"
                        placeholder="Code promo"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPromoMsg(
                            promoCode.trim()
                              ? "Code promo transmis avec la commande."
                              : ""
                          )
                        }
                      >
                        Appliquer
                      </button>
                    </div>
                  )}
                  {promoMsg && <small className="simseem-promo-note">{promoMsg}</small>}
                </div>

                <div className="simseem-pay-totals">
                  <div>
                    <span>Sous-total</span>
                    <span>{money(cartSubtotal)}</span>
                  </div>
                  <div>
                    <span>Livraison</span>
                    <span>{money(estimatedShipping)}</span>
                  </div>
                  <div className="simseem-pay-grand-total">
                    <strong>Total</strong>
                    <strong>{money(cartSubtotal + estimatedShipping)}</strong>
                  </div>
                </div>
              </div>
            </aside>
          </div>

          <footer className="simseem-pay-footer">
            <div className="simseem-pay-footer-inner">
              <Link href="/livres-en-arabe" onClick={() => setCheckoutOpen(false)}>
                Nous contacter
              </Link>
              <span className="simseem-pay-secure">
                <Lock size={14} /> Paiement sécurisé
              </span>
            </div>
          </footer>
        </div>
      )}
    </>
  );
}
