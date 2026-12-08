-- Clearly marked fictional demo catalogue. Safe to run repeatedly: categories
-- and products use stable unique slugs; conflicts are left untouched.
insert into public.categories(name, slug, description, image_url, is_active, display_order)
values
  ('DÉMO · Littérature algérienne', 'demo-litterature-algerienne', 'Catégorie fictive pour présenter les outils du Dashboard.', null, true, 900),
  ('DÉMO · Jeunesse', 'demo-jeunesse', 'Catégorie fictive pour présenter les outils du Dashboard.', null, true, 910),
  ('DÉMO · Bien-être', 'demo-bien-etre', 'Catégorie fictive pour présenter les outils du Dashboard.', null, true, 920),
  ('DÉMO · Essais', 'demo-essais', 'Catégorie fictive pour présenter les outils du Dashboard.', null, true, 930)
on conflict (slug) do nothing;

insert into public.products(
  title, slug, author, description, price, isbn, publisher, publication_date,
  page_count, category_id, stock_quantity, cover_image_url, cover_storage_path,
  availability, is_active, is_published, is_demo, is_featured, is_new
)
select d.title, d.slug, 'Auteur fictif de démonstration', d.description, d.price,
  null, null, null, d.page_count, c.id, 0, null, null,
  'unavailable', true, true, true, d.is_featured, false
from (values
  ('DÉMO | Le jardin des possibles', 'demo-le-jardin-des-possibles', 'demo-litterature-algerienne', 'Roman entièrement fictif de démonstration : une jeune botaniste découvre un jardin oublié et les récits de celles et ceux qui l’ont entretenu.', 900, 224, true),
  ('DÉMO | Les fenêtres de Tizi', 'demo-les-fenetres-de-tizi', 'demo-litterature-algerienne', 'Histoire fictive créée pour illustrer une fiche produit, autour de la mémoire familiale et des paysages de montagne.', 1200, 286, true),
  ('DÉMO | La ville au bord du vent', 'demo-la-ville-au-bord-du-vent', 'demo-litterature-algerienne', 'Récit imaginaire de démonstration sur une librairie de quartier et les chemins inattendus de ses lecteurs.', 750, 192, false),
  ('DÉMO | Une carte pour revenir', 'demo-une-carte-pour-revenir', 'demo-litterature-algerienne', 'Roman fictif signalé comme démonstration, consacré aux liens entre générations et aux lieux que l’on quitte.', 1450, 318, false),
  ('DÉMO | Le petit atlas des nuages', 'demo-le-petit-atlas-des-nuages', 'demo-jeunesse', 'Livre jeunesse imaginaire de démonstration qui invite à observer le ciel et à inventer des histoires.', 650, 48, true),
  ('DÉMO | Mina et le phare bleu', 'demo-mina-et-le-phare-bleu', 'demo-jeunesse', 'Aventure fictive pour jeunes lecteurs, créée uniquement pour tester les catégories et les commandes.', 800, 96, false),
  ('DÉMO | Le grand voyage de Sami', 'demo-le-grand-voyage-de-sami', 'demo-jeunesse', 'Conte imaginaire de démonstration sur la curiosité, l’entraide et un voyage en train.', 550, 64, false),
  ('DÉMO | Les animaux du jardin secret', 'demo-les-animaux-du-jardin-secret', 'demo-jeunesse', 'Album fictif de démonstration pour explorer la nature près de chez soi.', 1100, 40, false),
  ('DÉMO | Respirer au quotidien', 'demo-respirer-au-quotidien', 'demo-bien-etre', 'Guide pratique fictif de démonstration, avec des idées simples pour organiser des pauses dans la journée.', 950, 176, true),
  ('DÉMO | Le carnet des petites habitudes', 'demo-le-carnet-des-petites-habitudes', 'demo-bien-etre', 'Ouvrage imaginaire créé comme exemple de catalogue ; son contenu n’est pas un conseil médical.', 700, 128, false),
  ('DÉMO | Comprendre les récits de mémoire', 'demo-comprendre-les-recits-de-memoire', 'demo-essais', 'Essai fictif de démonstration présentant une réflexion générale sur les archives et les récits transmis.', 1350, 240, true),
  ('DÉMO | Lire les villes autrement', 'demo-lire-les-villes-autrement', 'demo-essais', 'Texte imaginaire de démonstration sur les espaces publics, les usages quotidiens et la vie de quartier.', 1600, 292, false)
) as d(title, slug, category_slug, description, price, page_count, is_featured)
join public.categories c on c.slug = d.category_slug
on conflict (slug) do nothing;
