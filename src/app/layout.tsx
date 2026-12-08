import type { Metadata } from "next";
import { Poppins, Space_Grotesk, Trirong } from "next/font/google";
import "./globals.css";

const trirong = Trirong({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-trirong",
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Livre En Ligne | Simseem",
  description:
    "Le site officiel de la librairie Cheikh. Nous vous proposons une vaste collection de titres, faites votre choix en un clic et le livre sera chez vous dans les meilleurs délais.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr"
      className={`h-full antialiased ${trirong.variable} ${poppins.variable} ${spaceGrotesk.variable}`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
