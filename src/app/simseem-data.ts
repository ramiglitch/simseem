export type CollectionRoute = {
  slug: string;
  title: string;
  description: string;
  showSidebar?: boolean;
  aliases?: string[];
};

export type StaticPageEntry = {
  path: string;
  title: string;
  snippet: string;
};

export type WilayaTariff = {
  code: string;
  name: string;
  domicile: number;
  stopDesk: number;
};

export const SIMSEEM_SOCIALS = {
  instagram: "https://www.instagram.com/librairie_cheikh/",
  facebook: "https://www.facebook.com/librairiemultilivres/?ref=pages_you_manage",
  phoneDisplay: "0552 84 67 43",
  phoneHref: "tel:0552846743",
  email: "multi-livres@outlook.fr",
};

export const SIMSEEM_IMAGES = {
  heroBooks:
    "https://static.wixstatic.com/media/11062b_6d1f83a6dd9f4aecaa01c6adf98b7a6b~mv2.jpg/v1/fill/w_1500%2Ch_700%2Cal_c%2Cq_85%2Cusm_0.66_1.00_0.01%2Cenc_avif%2Cquality_auto/11062b_6d1f83a6dd9f4aecaa01c6adf98b7a6b~mv2.jpg",
  contactBg:
    "https://static.wixstatic.com/media/71cdef67502e4a9d84c9cf3bd79a5049.jpg/v1/fill/w_1400%2Ch_700%2Cal_c%2Cq_85%2Cenc_avif%2Cquality_auto/71cdef67502e4a9d84c9cf3bd79a5049.jpg",
  aboutPhoto:
    "https://static.wixstatic.com/media/11062b_4f6fc962a6c64a0db65f8ac63c4822f7~mv2.jpg/v1/fill/w_900%2Ch_900%2Cal_c%2Cq_85%2Cenc_avif%2Cquality_auto/11062b_4f6fc962a6c64a0db65f8ac63c4822f7~mv2.jpg",
  policyBooks:
    "https://static.wixstatic.com/media/11062b_6d1f83a6dd9f4aecaa01c6adf98b7a6b~mv2.jpg/v1/fill/w_900%2Ch_900%2Cal_c%2Cq_85%2Cenc_avif%2Cquality_auto/11062b_6d1f83a6dd9f4aecaa01c6adf98b7a6b~mv2.jpg",
  deliveryPhoto:
    "https://static.wixstatic.com/media/11062b_4f6fc962a6c64a0db65f8ac63c4822f7~mv2.jpg/v1/fill/w_900%2Ch_600%2Cal_c%2Cq_85%2Cenc_avif%2Cquality_auto/11062b_4f6fc962a6c64a0db65f8ac63c4822f7~mv2.jpg",
  instagramIcon:
    "https://static.wixstatic.com/media/9f9c321c774844b793180620472aa4f1.png/v1/fill/w_26%2Ch_26%2Cal_c%2Cq_85%2Cenc_avif%2Cquality_auto/9f9c321c774844b793180620472aa4f1.png",
};

export const COLLECTION_ROUTES: CollectionRoute[] = [
  {
    slug: "litterature-en-francais",
    title: "Littérature en français",
    description: "Romans, récits et classiques de la littérature francophone.",
  },
  {
    slug: "litt-ratures-nouvelles",
    title: "Littérature algérienne",
    description: "Auteurs algériens, voix contemporaines et patrimoine littéraire.",
    showSidebar: true,
  },
  {
    slug: "litt-rature-trang-re",
    title: "Littérature étrangère",
    description: "Grandes œuvres traduites des littératures du monde.",
    showSidebar: true,
  },
  {
    slug: "essais-t-moignages",
    title: "Histoire / Essais / Témoignages / Documents",
    description: "Essais critiques, témoignages, enquêtes et documents historiques.",
    showSidebar: true,
  },
  {
    slug: "histoire-et-politique",
    title: "Histoire et politique",
    description: "Ouvrages d'histoire, géopolitique et sciences politiques.",
    showSidebar: true,
    aliases: ["histoire-et-politique-1"],
  },
  {
    slug: "bienêtreetviepratique",
    title: "Bien-être & vie pratique",
    description: "Développement personnel, psychologie, santé et guides pratiques.",
    showSidebar: true,
  },
  {
    slug: "religion",
    title: "Religion",
    description: "Spiritualité, études religieuses et textes de référence.",
    showSidebar: true,
  },
  {
    slug: "religion-en-arabe",
    title: "Religion en arabe",
    description: "Ouvrages religieux et classiques en langue arabe.",
    showSidebar: true,
  },
  {
    slug: "droit-en-francais",
    title: "Droit en français",
    description: "Codes, manuels juridiques et ouvrages de droit en français.",
    showSidebar: true,
  },
  {
    slug: "droit-en-arabe",
    title: "Droit en arabe",
    description: "Ouvrages de droit et législation en langue arabe.",
    showSidebar: true,
  },
  {
    slug: "universitaire",
    title: "Livres universitaires",
    description: "Manuels académiques, sciences, économie et ouvrages universitaires.",
    showSidebar: true,
    aliases: ["livres-universitaires"],
  },
  {
    slug: "jeunesse",
    title: "Jeunesse",
    description: "Romans jeunesse, bandes dessinées et découvertes pour adolescents.",
    showSidebar: true,
  },
  {
    slug: "enfants",
    title: "Enfants",
    description: "Albums illustrés, contes et livres éducatifs pour enfants.",
    showSidebar: true,
  },
  {
    slug: "livres-en-anglais",
    title: "Livres en anglais",
    description: "Fiction, non-fiction et best-sellers en langue anglaise.",
    showSidebar: true,
    aliases: ["livres-en-anglais-1", "books-in-english"],
  },
  {
    slug: "livres-en-arabe-1",
    title: "Livres en arabe",
    description: "Sélection de livres et littérature en langue arabe.",
    showSidebar: true,
    aliases: ["littérature-en-arabe"],
  },
  {
    slug: "vente-dédicace",
    title: "Vente dédicace",
    description: "Éditions spéciales et rencontres dédicaces à la librairie Cheikh.",
    showSidebar: true,
  },
  {
    slug: "livres-en-promotion",
    title: "Livres en promotion",
    description: "Offres spéciales et remises sur une sélection d'ouvrages.",
    showSidebar: true,
  },
];

export const STATIC_SITE_PAGES: StaticPageEntry[] = [
  {
    path: "/",
    title: "Accueil | Simseem",
    snippet:
      "Le site officiel de la librairie Cheikh. Nous vous proposons une vaste collection de titres, faites votre choix en un clic et le livre sera chez vous dans les meilleurs délais.",
  },
  {
    path: "/nouveaut-s",
    title: "Nouveautés",
    snippet: "Découvrez les dernières parutions et nouveautés 2026 disponibles chez Simseem.",
  },
  {
    path: "/catalogue",
    title: "Catalogue",
    snippet: "Parcourez l'ensemble du catalogue de la librairie Cheikh : littérature, essais, jeunesse, livres en arabe et anglais.",
  },
  {
    path: "/livres-en-arabe",
    title: "À propos — Librairie Cheikh",
    snippet:
      "Depuis la création de la librairie CHEIKH en 1930 à Tizi Ouzou, nous avons créé Simseem en 2020 pour nous rapprocher de nos lecteurs partout en Algérie. Tél : 0552 84 67 43.",
  },
  {
    path: "/politique-de-la-boutique",
    title: "Politique de la boutique & Tarifs de livraison",
    snippet:
      "Procédure de commande, modalité de paiement à la livraison via Yalidine (domicile et stop-desk), échange sous 24h et tarifs par wilaya.",
  },
  {
    path: "/cart-page",
    title: "Mon panier",
    snippet: "Consultez votre panier, estimez la livraison Yalidine par wilaya et finalisez votre commande.",
  },
  ...COLLECTION_ROUTES.map((col) => ({
    path: `/${col.slug}`,
    title: col.title,
    snippet: col.description,
  })),
];

export const ALGERIA_WILAYA_TARIFFS: WilayaTariff[] = [
  { code: "01", name: "Adrar", domicile: 1400, stopDesk: 1000 },
  { code: "02", name: "Chlef", domicile: 700, stopDesk: 450 },
  { code: "03", name: "Laghouat", domicile: 950, stopDesk: 600 },
  { code: "04", name: "Oum El Bouaghi", domicile: 800, stopDesk: 500 },
  { code: "05", name: "Batna", domicile: 800, stopDesk: 500 },
  { code: "06", name: "Béjaïa", domicile: 650, stopDesk: 450 },
  { code: "07", name: "Biskra", domicile: 900, stopDesk: 550 },
  { code: "08", name: "Béchar", domicile: 1100, stopDesk: 750 },
  { code: "09", name: "Blida", domicile: 600, stopDesk: 450 },
  { code: "10", name: "Bouira", domicile: 600, stopDesk: 450 },
  { code: "11", name: "Tamanrasset", domicile: 1600, stopDesk: 1200 },
  { code: "12", name: "Tébessa", domicile: 850, stopDesk: 550 },
  { code: "13", name: "Tlemcen", domicile: 850, stopDesk: 550 },
  { code: "14", name: "Tiaret", domicile: 800, stopDesk: 500 },
  { code: "15", name: "Tizi Ouzou", domicile: 500, stopDesk: 400 },
  { code: "16", name: "Alger", domicile: 550, stopDesk: 450 },
  { code: "17", name: "Djelfa", domicile: 900, stopDesk: 550 },
  { code: "18", name: "Jijel", domicile: 700, stopDesk: 450 },
  { code: "19", name: "Sétif", domicile: 700, stopDesk: 450 },
  { code: "20", name: "Saïda", domicile: 850, stopDesk: 550 },
  { code: "21", name: "Skikda", domicile: 750, stopDesk: 500 },
  { code: "22", name: "Sidi Bel Abbès", domicile: 800, stopDesk: 500 },
  { code: "23", name: "Annaba", domicile: 750, stopDesk: 500 },
  { code: "24", name: "Guelma", domicile: 800, stopDesk: 500 },
  { code: "25", name: "Constantine", domicile: 750, stopDesk: 500 },
  { code: "26", name: "Médéa", domicile: 700, stopDesk: 450 },
  { code: "27", name: "Mostaganem", domicile: 800, stopDesk: 500 },
  { code: "28", name: "M'Sila", domicile: 800, stopDesk: 500 },
  { code: "29", name: "Mascara", domicile: 800, stopDesk: 500 },
  { code: "30", name: "Ouargla", domicile: 1000, stopDesk: 650 },
  { code: "31", name: "Oran", domicile: 750, stopDesk: 500 },
  { code: "32", name: "El Bayadh", domicile: 1000, stopDesk: 650 },
  { code: "33", name: "Illizi", domicile: 1600, stopDesk: 1300 },
  { code: "34", name: "Bordj Bou Arréridj", domicile: 700, stopDesk: 450 },
  { code: "35", name: "Boumerdès", domicile: 550, stopDesk: 450 },
  { code: "36", name: "El Tarf", domicile: 850, stopDesk: 550 },
  { code: "37", name: "Tindouf", domicile: 1600, stopDesk: 1300 },
  { code: "38", name: "Tissemsilt", domicile: 800, stopDesk: 500 },
  { code: "39", name: "El Oued", domicile: 950, stopDesk: 600 },
  { code: "40", name: "Khenchela", domicile: 850, stopDesk: 550 },
  { code: "41", name: "Souk Ahras", domicile: 850, stopDesk: 550 },
  { code: "42", name: "Tipaza", domicile: 600, stopDesk: 450 },
  { code: "43", name: "Mila", domicile: 750, stopDesk: 500 },
  { code: "44", name: "Aïn Defla", domicile: 700, stopDesk: 450 },
  { code: "45", name: "Naâma", domicile: 1050, stopDesk: 700 },
  { code: "46", name: "Aïn Témouchent", domicile: 800, stopDesk: 500 },
  { code: "47", name: "Ghardaïa", domicile: 950, stopDesk: 600 },
  { code: "48", name: "Relizane", domicile: 800, stopDesk: 500 },
  { code: "49", name: "Timimoun", domicile: 1400, stopDesk: 1000 },
  { code: "51", name: "Ouled Djellal", domicile: 950, stopDesk: 600 },
  { code: "52", name: "Béni Abbès", domicile: 1200, stopDesk: 850 },
  { code: "53", name: "In Salah", domicile: 1600, stopDesk: 1200 },
  { code: "55", name: "Touggourt", domicile: 950, stopDesk: 600 },
  { code: "57", name: "El M'Ghair", domicile: 950, stopDesk: 600 },
  { code: "58", name: "El Meniaa", domicile: 1050, stopDesk: 700 },
];

export function findCollectionByPath(pathname: string): CollectionRoute | undefined {
  const clean = decodeURIComponent(pathname).replace(/^\/+|\/+$/g, "").toLowerCase();
  return COLLECTION_ROUTES.find(
    (col) =>
      col.slug.toLowerCase() === clean ||
      (col.aliases?.some((alias) => alias.toLowerCase() === clean) ?? false)
  );
}
