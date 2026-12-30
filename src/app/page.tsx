import { whoReads } from "@/lib/ai";
import { DRAFT_KEY } from "@/lib/draft";
import Home from "./Home";

// Rendered on each visit, so the privacy line always names every provider in use.
export const dynamic = "force-dynamic";
/** Runs before the page is drawn, so a person with saved work never sees the start page flash. */
const HIDE = `try{var d=JSON.parse(localStorage.getItem("${DRAFT_KEY}"));if(d&&(d.text||d.draft))document.documentElement.dataset.draft=""}catch(e){}`;

export default function Page() {
  return <><script dangerouslySetInnerHTML={{ __html: HIDE }} /><Home provider={whoReads()} /></>;
}
