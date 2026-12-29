"use client";

import { useEffect, useRef, useState } from "react";
import { briefText, checklist, decisionDebt, GATE_NAMES, lineFor, NAMES, questionsText, STATUS_NAMES, toAsk, type Question } from "@/lib/brief";
import { BAKERY_MESSAGE, BAKERY_PROPOSALS, BAKERY_REPLIES } from "@/lib/example";
import { addByHand, approve, buildPoints, mark, proposeAnswer } from "@/lib/label";
import { blockers, earned, gate, isField, readiness, statusesOf, WEIGHTS, type Statuses } from "@/lib/score";
import { FIELDS, type Decoded, type Point, type Template } from "@/lib/types";

interface Draft extends Decoded { message: string; title: string; ticked: string[] }
const KEY = "briefready-draft-v1";
const MAX = 8000;

function loadDraft(): { text: string; draft: Draft | null } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return saved && typeof saved.text === "string" ? saved : null;
  } catch { return null; }
}

export default function Home({ provider }: { provider: string }) {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const saved = loadDraft();
    if (saved) { setText(saved.text); setDraft(saved.draft); }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify({ text, draft })); } catch { /* storage is full or blocked: the app still works */ }
  }, [text, draft, loaded]);

  async function decode(message: string, template?: Template) {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/decode", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, template }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDraft({ ...(data as Decoded), message, title: "", ticked: [] });
    } catch (e) {
      setError(e instanceof Error && e.message && !(e instanceof TypeError) ? e.message : "Could not reach the server. Your text is safe. Please try again.");
    } finally { setBusy(false); }
  }

  function example(answered: boolean) {
    const now = new Date();
    const built = buildPoints(BAKERY_MESSAGE, BAKERY_PROPOSALS, "website", now);
    const points = !answered ? built.points : built.points.map((p) =>
      p.kind in BAKERY_REPLIES ? proposeAnswer(p, BAKERY_REPLIES[p.kind as keyof typeof BAKERY_REPLIES], now) ?? p : p);
    setText(BAKERY_MESSAGE); setError("");
    setDraft({ mode: "example", notice: "This is a saved example that we wrote. The AI was not called. The same quote checks, labels and score rules were applied.",
      template: "website", points, rejected: built.rejected, message: BAKERY_MESSAGE, title: "Bakery website", ticked: [] });
  }

  if (!loaded) return <main className="wrap" aria-busy="true" />;
  return (
    <main className="wrap">
      <header className="top">
        <h1>BriefReady</h1>
        {draft && <button onClick={() => { if (confirm("Start over? This clears the current brief from this browser.")) { setDraft(null); setText(""); } }}>Start over</button>}
      </header>
      {draft
        ? <Workspace draft={draft} setDraft={setDraft} />
        : (
          <section className="paste">
            <h2>What did the client ask for?</h2>
            <p>Paste their message. You will see what is confirmed, what is unclear, and what to ask next.</p>
            <form onSubmit={(e) => { e.preventDefault(); void decode(text.trim()); }}>
              <label htmlFor="message">Client’s message</label>
              <textarea id="message" rows={8} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="Copy it from chat or email, in any language" aria-describedby="privacy" />
              <p id="privacy" className="small">The message is sent to an AI model hosted by {provider} to be read. Remove phone numbers, addresses and other private details first. Your draft is kept only in this browser.</p>
              <div className="row">
                <button className="primary" disabled={busy || !text.trim()}>{busy ? "Reading the message…" : "Check this message"}</button>
              </div>
            </form>
            <div className="row examples">
              <span>No message to hand?</span>
              <button onClick={() => example(false)} disabled={busy}>Try the bakery example</button>
              <button onClick={() => example(true)} disabled={busy}>See it answered</button>
            </div>
            <p role="alert" className="error">{error}</p>
          </section>
        )}
    </main>
  );
}

function Breakdown({ statuses }: { statuses: Statuses }) {
  return (
    <details>
      <summary>How this score is made</summary>
      <table>
        <thead><tr><th scope="col">Decision</th><th scope="col">Label</th><th scope="col">Score</th></tr></thead>
        <tbody>{FIELDS.map((f) => <tr key={f}><th scope="row">{NAMES[f]}</th><td>{STATUS_NAMES[statuses[f]]}</td><td>{earned(f, statuses[f])} of {WEIGHTS[f]}</td></tr>)}</tbody>
      </table>
      <p className="small">Confirmed or flexible earns all of it, “I don’t know” half, Unclear a quarter and Missing nothing. Fixed rules in code set this score, not the AI.</p>
    </details>
  );
}

type Tab = "points" | "questions" | "brief" | "checklist";

function Workspace({ draft, setDraft: save }: { draft: Draft; setDraft: (d: Draft) => void }) {
  const [history, setHistory] = useState<Draft[]>([]);
  // Changes to points can be undone. Typing a title and ticking boxes cannot, and do not need to be.
  function setDraft(next: Draft) {
    if (next.points !== draft.points) setHistory([...history.slice(-19), draft]);
    save(next);
  }
  function undo() {
    const last = history.at(-1);
    if (!last) return;
    setHistory(history.slice(0, -1));
    save({ ...draft, points: last.points, template: last.template });
  }
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("points");
  const { points, message } = draft;
  const statuses = statusesOf(points);
  const score = readiness(statuses);
  const label = gate(statuses);
  const open = blockers(statuses);
  const asks = toAsk(points);

  const replace = (next: Point) => setDraft({ ...draft, points: points.map((p) => (p.id === next.id ? next : p)) });
  const remove = (id: string) => setDraft({ ...draft, points: points.filter((p) => p.id !== id) });
  function changeTemplate(template: Template) {
    const extras = ["pages", "hosting"];
    const kept = points.filter((p) => !(extras.includes(p.kind) && p.status === "missing"));
    const added = template === "website" ? extras.filter((k) => !kept.some((p) => p.kind === k))
      .map((k): Point => ({ id: k, kind: k as Point["kind"], status: "missing", reading: "", evidence: null, added: null, why: "Not mentioned in the message.", approvable: false })) : [];
    setDraft({ ...draft, template, points: [...kept, ...added] });
  }
  function addFeature() {
    const id = `feature-added-${crypto.randomUUID()}`;
    setDraft({ ...draft, points: [...points, { id, kind: "feature", status: "missing", reading: "", evidence: null, added: null, why: "Added by you. Describe it below.", approvable: false }] });
    setSelected(id);
  }

  const tabs: [Tab, string][] = [["points", "Points"], ["questions", `Questions (${asks.length})`], ["brief", "Brief"], ["checklist", "Checklist"]];
  return (
    <>
      <section className="status" aria-label="Readiness">
        <input className="title" aria-label="Brief title" placeholder="Name this brief" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <div className="meter" role="img" aria-label={`Brief Readiness ${score}%`}><span style={{ width: `${score}%` }} /></div>
        <p aria-live="polite"><strong>{score}%</strong> <span className={`gate ${label}`}>{GATE_NAMES[label]}</span></p>
        <p className="small wide">{label === "ready" ? "Enough is settled to quote." : label === "advice" ? "The client wants advice. Not enough is settled to quote." : `Still to settle: ${open.map((f) => NAMES[f].toLowerCase()).join(", ")}.`}</p>
        <Breakdown statuses={statuses} />
        <button onClick={undo} disabled={history.length === 0}>Undo last change</button>
      </section>

      {draft.notice && <p className="notice">{draft.notice}</p>}
      {draft.rejected > 0 && <p className="notice">{draft.rejected} AI {draft.rejected === 1 ? "suggestion was" : "suggestions were"} rejected because the quoted words are not in the message.</p>}

      <div className="columns">
        <section className="original" aria-label="Original message">
          <h2>Original message</h2>
          <Original message={message} point={points.find((p) => p.id === selected)} />
          <label className="template">Project type{" "}
            <select value={draft.template} onChange={(e) => changeTemplate(e.target.value as Template)}>
              <option value="website">Website</option><option value="general">General</option>
            </select>
          </label>
          {draft.template === "general" && <p className="small">The General template checks the five key decisions only. Gaps specific to this type of project may be missed.</p>}
        </section>

        <section className="work">
          <nav className="tabs" aria-label="Views">
            {tabs.map(([id, name]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>)}
          </nav>
          {tab === "points" && (
            <>
              <ul className="points">
                {points.map((p) => <PointRow key={p.id} point={p} open={selected === p.id} toggle={() => setSelected(selected === p.id ? null : p.id)} replace={replace} remove={() => { remove(p.id); setSelected(null); }} />)}
              </ul>
              <button onClick={addFeature}>Add a feature</button>
            </>
          )}
          {tab === "questions" && <Questions points={points} replace={replace} />}
          {tab === "brief" && <BriefView key={briefText(draft.title, points)} text={briefText(draft.title, points)} />}
          {tab === "checklist" && <Checklist points={points} ticked={draft.ticked} setTicked={(ticked) => setDraft({ ...draft, ticked })} />}
        </section>
      </div>
    </>
  );
}

function Original({ message, point }: { message: string; point?: Point }) {
  const ref = useRef<HTMLElement>(null);
  const e = point?.evidence;
  const here = e?.source === "message" ? e : null;
  // Braces matter: newer browsers return a promise here, which React would treat as a clean-up function.
  useEffect(() => { ref.current?.scrollIntoView({ block: "nearest" }); }, [here?.start, here?.end]);
  return (
    <>
      <blockquote>{here ? <>{message.slice(0, here.start)}<mark ref={ref}>{message.slice(here.start, here.end)}</mark>{message.slice(here.end)}</> : message}</blockquote>
      <p className="small" aria-live="polite">
        {!point ? "Select a point to see the words behind it."
          : here ? `Highlighted: “${here.text}”`
          : e?.source === "reply" ? <>From the client’s reply: <mark>{e.text}</mark></>
          : point.added ? "You added this. It is not in the client’s words." : "Nothing in the message covers this."}
      </p>
    </>
  );
}

const Badge = ({ point }: { point: Point }) => <span className={`badge ${point.status}`}>{STATUS_NAMES[point.status]}</span>;

function PointRow({ point, open, toggle, replace, remove }: { point: Point; open: boolean; toggle: () => void; replace: (p: Point) => void; remove: () => void }) {
  const [typed, setTyped] = useState(point.added ?? "");
  return (
    <li className={open ? "open" : ""}>
      <button className="point" aria-expanded={open} onClick={toggle}>
        <Badge point={point} />
        <span className="name">{NAMES[point.kind]}</span>
        <span className="words">{point.evidence ? `“${point.evidence.text}”` : point.added ?? (point.status === "missing" ? "To be confirmed" : point.reading)}</span>
      </button>
      {open && (
        <div className="detail">
          <p>{point.why}</p>
          {point.evidence && point.reading && <p><b>Our reading:</b> {point.reading}</p>}
          {point.added && <p><b>Added by you:</b> {point.added}</p>}
          <form className="row" onSubmit={(e) => { e.preventDefault(); replace(addByHand(point, typed, new Date())); }}>
            <label htmlFor={`edit-${point.id}`}>Write it yourself</label>
            <input id={`edit-${point.id}`} value={typed} onChange={(e) => setTyped(e.target.value)} />
            <button>Save</button>
          </form>
          <div className="row">
            {point.approvable && point.status === "unclear" && <button className="primary" onClick={() => replace(approve(point))}>The words support this</button>}
            {point.status !== "dontknow" && point.kind !== "deliverable" && <button onClick={() => replace(mark(point, "dontknow"))}>I don’t know</button>}
            {(point.kind === "deadline" || point.kind === "budget") && point.status !== "flexible" &&
              <button onClick={() => replace(mark(point, "flexible"))}>{point.kind === "deadline" ? "Deadline is flexible" : "Open to quotes"}</button>}
            {!isField(point.kind) && <button onClick={remove}>Remove</button>}
          </div>
        </div>
      )}
    </li>
  );
}

function Questions({ points, replace }: { points: Point[]; replace: (p: Point) => void }) {
  const debt = decisionDebt(points);
  const asks = debt.filter((q) => q.point.status !== "dontknow");
  const left = debt.filter((q) => q.point.status === "dontknow");
  if (!debt.length) return <p>Nothing is left to ask.</p>;
  return (
    <>
      <p>Open decisions, most important first. Send the questions, then paste each answer here.</p>
      {asks.length > 0 && <Copy text={questionsText(points)} name="Copy questions" />}
      <ol className="questions">{asks.map((q) => <Ask key={q.point.id} q={q} replace={replace} />)}</ol>
      {left.length > 0 && <><h3>Left open: the client does not know yet</h3><ul className="questions">{left.map((q) => <Ask key={q.point.id} q={q} replace={replace} />)}</ul></>}
    </>
  );
}

/** Quick answers are recorded as added by you, because they are not the client's own words. */
function quickAnswers(p: Point): [string, () => Point][] {
  const typed = (text: string) => () => addByHand(p, text, new Date());
  const unknown: [string, () => Point] = ["Client doesn’t know", () => mark(p, "dontknow")];
  switch (p.kind) {
    case "deliverable": return [];
    case "deadline": return [["Deadline is flexible", () => mark(p, "flexible")], unknown];
    case "budget": return [["Open to quotes", () => mark(p, "flexible")], unknown];
    case "contentOwner": return [["Client provides it", typed("The client provides the text, photos and logo")], ["Freelancer provides it", typed("The freelancer provides the text, photos and logo")], unknown];
    case "hosting": return [["Client has both", typed("The client has a domain name and hosting")], ["Needs both", typed("A domain name and hosting are needed")], unknown];
    default: return [unknown];
  }
}

function Ask({ q, replace }: { q: Question; replace: (p: Point) => void }) {
  const [reply, setReply] = useState("");
  const [next, setNext] = useState<Point | null>(null);
  const id = `reply-${q.point.id}`;
  return (
    <li>
      <p className="ask"><b>{NAMES[q.point.kind]}</b>{q.weight > 0 && <span className="small"> worth {q.weight}%</span>}<br />{q.ask}</p>
      <p className="small">If you guess: {q.risk}</p>
      {!next ? (<>
        <form className="row" onSubmit={(e) => { e.preventDefault(); setNext(proposeAnswer(q.point, reply, new Date())); }}>
          <label htmlFor={id}>Client’s answer</label>
          <input id={id} value={reply} maxLength={1000} onChange={(e) => setReply(e.target.value)} />
          <button disabled={!reply.trim()}>Review answer</button>
        </form>
        <div className="row quick" role="group" aria-label={`Quick answers for ${NAMES[q.point.kind].toLowerCase()}`}>
          {quickAnswers(q.point).filter(([, make]) => make().status !== q.point.status).map(([name, make]) => <button key={name} onClick={() => setNext(make())}>{name}</button>)}
        </div>
      </>) : (
        <div className="diff" role="group" aria-label="Review this answer">
          <p><b>Before</b> <Badge point={q.point} /> <del>{lineFor(q.point)}</del></p>
          <p><b>After</b> <Badge point={next} /> <ins>{lineFor(next)}</ins></p>
          <p className="small">{next.why} The brief changes only if you approve.</p>
          <div className="row">
            <button className="primary" autoFocus onClick={() => replace(next)}>Approve</button>
            <button onClick={() => setNext(null)}>Reject</button>
          </div>
        </div>
      )}
    </li>
  );
}

function BriefView({ text }: { text: string }) {
  const [value, setValue] = useState(text);
  return (
    <>
      <label htmlFor="brief">Edit the wording before you copy it. Changing a point rebuilds this text.</label>
      <textarea id="brief" rows={20} value={value} onChange={(e) => setValue(e.target.value)} />
      <Copy text={value} name="Copy brief" />
    </>
  );
}

function Checklist({ points, ticked, setTicked }: { points: Point[]; ticked: string[]; setTicked: (t: string[]) => void }) {
  const { agreed, open } = checklist(points);
  return (
    <>
      <h3>Settled</h3>
      {agreed.length === 0 && <p>Nothing is settled yet.</p>}
      <ul className="checks">{agreed.map((p) => (
        <li key={p.id}><label><input type="checkbox" checked={ticked.includes(p.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, p.id] : ticked.filter((t) => t !== p.id))} /> <span><b>{NAMES[p.kind]}:</b> {lineFor(p)}</span></label></li>
      ))}</ul>
      {open.length > 0 && <><h3>To be confirmed</h3><ul>{open.map((p) => <li key={p.id}><b>{NAMES[p.kind]}</b> ({STATUS_NAMES[p.status]})</li>)}</ul></>}
    </>
  );
}

function Copy({ text, name }: { text: string; name: string }) {
  const [state, setState] = useState("");
  return (
    <div className="row">
      <button className="primary" onClick={() => navigator.clipboard.writeText(text).then(() => setState("Copied."), () => setState("Copying was blocked. Select the text and copy it by hand."))}>{name}</button>
      <span role="status">{state}</span>
    </div>
  );
}
