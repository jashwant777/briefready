import type { Metadata, Viewport } from "next";
import { SITE } from "@/lib/site";
import "./globals.css";

const title = "BriefReady: turn an unclear client message into a clear brief";
const description = "Paste a client’s message. See what is confirmed, unclear or missing in their own words, then get the questions to ask, an editable brief and a checklist.";
export const metadata: Metadata = {
  metadataBase: new URL(SITE), title, description, alternates: { canonical: "/" },
  openGraph: { title, description, url: "/", siteName: "BriefReady", type: "website", locale: "en_IN" },
  twitter: { card: "summary", title, description },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  // The script in page.tsx may add an attribute here before React starts.
  return <html lang="en" suppressHydrationWarning><body>{children}</body></html>;
}
