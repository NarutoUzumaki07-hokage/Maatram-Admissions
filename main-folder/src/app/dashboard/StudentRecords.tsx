import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { queueLabel, type Application } from "./data";
import { summary } from "./review";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import ReviewWorkspace from "./ReviewWorkspace";
import "./records.css";

const segments = ["All records", "Needs review", "Verified"];
const pageSize = 25;

export default function StudentRecords({ rows, applications, loading, scope, accessCode, prepItems, inspect, setReviewing }: {
  rows: Application[];
  applications: Application[];
  loading: boolean;
  scope: string;
  accessCode: () => string;
  prepItems: PreprocessorItem[];
  inspect: (row: Application) => void;
  setReviewing: (active: boolean) => void;
}) {
  const [segment, setSegment] = useState(0);
  const [query, setQuery] = useState("");
  const [issue, setIssue] = useState("");
  const [page, setPage] = useState(0);
  const [session, setSession] = useState<string[]>([]);
  const [position, setPosition] = useState(0);
  const [skips, setSkips] = useState(0);
  const [drafts, setDrafts] = useState<string[]>([]);
  const scroll = useRef(0);
  const trigger = useRef<HTMLElement | null>(null);
  const [lastScope, setLastScope] = useState(scope);
  if (lastScope !== scope) {
    setLastScope(scope);
    setPage(0);
    setIssue("");
  }

  const records = rows.map(row => ({ row, ...summary(row) }));
  const counts = [rows.length, records.filter(r => r.pending).length, records.filter(r => r.verified).length];
  const types = [...new Set(records.flatMap(r => r.pending ? r.types : []))].sort();
  const search = query.trim().toLowerCase().replace(/^#/, "");
  const results = records.filter(({ row, pending, verified, types }) =>
    (segment === 0 || (segment === 1 ? pending : verified)) &&
    (!issue || (pending && types.includes(issue))) &&
    (!search || row.id.toLowerCase().includes(search) || row.full_name?.toLowerCase().includes(search)));
  const pending = results.filter(r => r.pending).map(r => r.row.id);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(results.length / pageSize) - 1));
  const active = records.find(r => r.row.id === session[position] && r.pending);


  useEffect(() => () => setReviewing(false), [setReviewing]);

  function start(id: string) {
    scroll.current = window.scrollY;
    trigger.current = document.activeElement as HTMLElement;
    const index = pending.indexOf(id);
    setSession([...pending.slice(index), ...pending.slice(0, index)]);
    setPosition(0);
    setSkips(0);
    setReviewing(true);
    window.scrollTo(0, 0);
  }

  function back() {
    setSession([]);
    setReviewing(false);
    requestAnimationFrame(() => {
      trigger.current?.focus({ preventScroll: true });
      window.scrollTo(0, scroll.current);
    });
  }

  function next(saved: boolean) {
    if (saved) setDrafts(ids => [...new Set([...ids, session[position]])]);
    else setSkips(n => n + 1);
    setPosition(n => n + 1);
    window.scrollTo(0, 0);
  }

  function reset() {
    setSegment(0);
    setQuery("");
    setIssue("");
    setPage(0);
  }

  if (active) return (
    <ReviewWorkspace key={active.row.id} row={active.row} applications={applications}
      accessCode={accessCode()} prepItems={prepItems} back={back} next={next}
      position={position} total={session.length} duplicate={active.types.includes("Possible duplicate")}/>
  );

  const complete = !records.some(r => r.row.queue === "processing") &&
    !counts[1] && rows.length > 0 && rows.length === applications.length;
  if (session.length || (segment === 1 && complete)) return (
    <section className="blank" role="status">
      <CheckCircle2/>
      <h2>{complete ? "You’re all caught up!" : "End of this review pass"}</h2>
      <p>{complete ? "No flagged records are awaiting review." :
        `${position - skips} drafts saved in this tab · ${skips} skipped. ${counts[1]} still need review.`}</p>
      {!complete && <button className="underline" onClick={back}>Back to filtered records</button>}
      <button className="action" onClick={() => { reset(); back(); }}>View all records</button>
    </section>
  );

  return (
    <section className="ocr-records" aria-label="Student records" aria-busy={loading}>
      <div className="ocr-line">
        <div className="ocr-segments" role="group" aria-label="Filter records">
          {segments.map((name, i) => (
            <button key={name} aria-pressed={segment === i}
              onClick={() => { setSegment(i); setPage(0); if (i === 2) setIssue(""); }}>
              {name} <span>{counts[i]}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="ocr-search"><Search size={16}/>
            <input type="search" value={query} aria-label="Search name or application ID" placeholder="Search name or application ID"
              onChange={e => { setQuery(e.target.value); setPage(0); }}/>
          </label>
          {segment !== 2 && <select aria-label="Issue type" value={issue} onChange={e => { setIssue(e.target.value); setPage(0); }}>
            <option value="">All issue types</option>
            {types.map(type => <option key={type}>{type}</option>)}
          </select>}
          <span className="ocr-muted" role="status">{loading ? "Refreshing…" : results.length + (results.length === 1 ? " record" : " records")}</span>
        </div>
      </div>
      {!results.length ? (
        <div className="blank">
          <h2>{search || issue ? "No matching records" : "No records in this view"}</h2>
          {(query || issue || segment !== 0) && <button className="underline" onClick={reset}>Clear search and filters</button>}
        </div>
      ) : (
        <table className="ocr-table">
          <thead><tr><th>Student name</th><th>Application ID</th><th>{segment === 1 ? "Issue type" : "OCR status"}</th>
            {segment !== 2 && <th>Flagged fields</th>}<th>Action</th></tr></thead>
          <tbody>{results.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(({ row, pending, verified, primary, types, fields }) => (
            <tr key={row.id} onClick={() => inspect(row)} className="cursor-pointer">
              <td><b>{row.full_name || "Unnamed student"}</b>{segment !== 1 && <small>{row.district}</small>}</td>
              <td>#{row.id}</td>
              <td>{pending ? <span className="ocr-flag">{primary}{types.length > 1 && " +" + (types.length - 1) + " more"}</span> :
                verified ? "Verified" : queueLabel(row)}
                {drafts.includes(row.id) && pending && <small>Draft in this tab</small>}
              </td>
              {segment !== 2 && <td>{fields ? fields + (fields === 1 ? " field" : " fields") : "—"}</td>}
              <td><button className="ocr-review" onClick={e => { e.stopPropagation(); inspect(row); }}>
                {pending ? "Review" : "View"} <ArrowRight size={14}/></button></td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {results.length > pageSize && <div className="ocr-pagination">
        <button aria-label="Previous page" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={18}/></button>
        Page {currentPage + 1} of {Math.ceil(results.length / pageSize)}
        <button aria-label="Next page" disabled={(currentPage + 1) * pageSize >= results.length} onClick={() => setPage(currentPage + 1)}><ChevronRight size={18}/></button>
      </div>}
    </section>
  );
}
