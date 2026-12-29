import { whoReads } from "@/lib/ai";
import Home from "./Home";

// Rendered on each visit, so the privacy line always names every provider in use.
export const dynamic = "force-dynamic";
export default function Page() {
  return <Home provider={whoReads()} />;
}
