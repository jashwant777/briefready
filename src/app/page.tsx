import { aiSettings } from "@/lib/ai";
import Home from "./Home";

// Rendered on each visit, so the privacy line always names the provider in use.
export const dynamic = "force-dynamic";
export default function Page() {
  return <Home provider={aiSettings().name} />;
}
