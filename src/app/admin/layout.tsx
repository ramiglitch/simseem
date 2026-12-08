import type { Metadata } from "next";
import { Inter, IBM_Plex_Sans_Arabic } from "next/font/google";
import "./admin.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-admin-sans",
  display: "swap",
});

const arabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-admin-arabic",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Administration | Simseem — Librairie Cheikh",
  description: "Tableau de bord d'administration de la librairie Simseem.",
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`adm-root ${inter.variable} ${arabic.variable}`}>
      {children}
    </div>
  );
}
