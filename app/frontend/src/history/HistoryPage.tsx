import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import * as Popover from "@radix-ui/react-popover";
import {
  ArrowDownWideNarrow,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CloudOff,
  Download,
  Eye,
  FileSearch,
  History,
  Image,
  Layers,
  LoaderCircle,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Video,
  X,
} from "lucide-react";
import type { useVideo } from "../video/useVideo";
import { clock } from "../video/timeline";
import { root, request, remove, type Entry, type Listing } from "./api";
import { when, Classes, Result, Inspect, Confirm } from "./Dialogs";
import "./history.css";

const initial = { q: "", kind: "all", sort: "newest", page: 1 };
const sorts = [
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["name", "File name (A–Z)"],
];
const storage = "roadvision.history.filters";
type Action =
  { mode: "view" | "download"; item: Entry } | { mode: "delete"; item?: Entry };
function Sort({
  value,
  change,
}: {
  value: string;
  change: (value: string) => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger className="ia-btn hs-sort" aria-label="Sort results">
        <ArrowDownWideNarrow />
        {sorts.find(([id]) => id === value)?.[1]}
        <ChevronDown />
      </Popover.Trigger>
      <Popover.Content
        align="end"
        sideOffset={6}
        className="hs-options"
        aria-label="Sort results"
      >
        {sorts.map(([key, label]) => (
          <Popover.Close
            key={key}
            aria-pressed={value === key}
            onClick={() => change(key)}
          >
            {label}
            {value === key && <Check />}
          </Popover.Close>
        ))}
      </Popover.Content>
    </Popover.Root>
  );
}
function Row({ item, open }: { item: Entry; open: (action: Action) => void }) {
  const [date, time] = when(item);
  const video = item.kind === "video";
  return (
    <div className="hs-row" role="row">
      <div role="cell" className="hs-file">
        <span className="hs-thumb">
          <img alt="" src={root + "/" + item.id + "/thumbnail"} />
          {video && <Play fill="white" />}
        </span>
        <div>
          <button
            className="hs-name"
            title={item.name}
            onClick={() => open({ item, mode: "view" })}
          >
            {item.name}
          </button>
          <small>
            {video
              ? "Video · " + clock(item.duration)
              : "Image · " + item.width + " × " + item.height}
          </small>
        </div>
      </div>
      <div role="cell">
        {time}
        <small>{date}</small>
      </div>
      <div role="cell">
        <Result item={item} />
      </div>
      <div role="cell">
        <Classes item={item} />
      </div>
      <div role="cell" className="hs-actions">
        {(
          [
            ["view", "View", Eye],
            ["download", "Download", Download],
            ["delete", "Delete", Trash2],
          ] as const
        ).map(([mode, label, Icon]) => (
          <button
            key={mode}
            className={"hs-icon " + mode}
            title={label + " result"}
            aria-label={label + " " + item.name}
            onClick={() => open({ item, mode })}
          >
            <Icon />
          </button>
        ))}
      </div>
    </div>
  );
}

export function HistoryPage({
  video,
  forgetImage,
}: {
  video: ReturnType<typeof useVideo>;
  forgetImage: (id?: string) => void;
}) {
  const navigate = useNavigate();
  const [filters, set] = useState<typeof initial>(
    () => JSON.parse(sessionStorage.getItem(storage) ?? "null") ?? initial,
  );
  const [list, show] = useState<Listing>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [action, open] = useState<Action>();
  const [notice, notify] = useState("");
  const [busy, pending] = useState(false);
  const [error, message] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { page, kind, q, sort } = filters;
  function change(next: Partial<typeof initial>) {
    set((f) => ({ ...f, page: 1, ...next }));
  }
  function refresh() {
    retry((n) => n + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const query = new URLSearchParams({ kind, sort, q, page: String(page) });
    sessionStorage.setItem(storage, JSON.stringify(filters));
    request<Listing>(root + "?" + query, signal)
      .then((data) => {
        if (signal.aborted) return;
        show(data);
        fail(false);
        if (
          !data.total &&
          (q || kind !== "all" || sort !== "newest" || page !== 1)
        )
          set(initial);
        else if (data.page !== page) change({ page: data.page });
      })
      .catch(() => {
        if (!signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [filters, attempt, video.active]);
  useEffect(() => {
    window.addEventListener("focus", refresh);
    window.addEventListener("roadvision:image-saved", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("roadvision:image-saved", refresh);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => notify(""), 4000);
    return () => clearTimeout(id);
  }, [notice]);
  const total = list?.total ?? 0;
  const pages = Math.ceil((list?.matched ?? 0) / 5);
  const confirmed = useRef<Listing>(undefined);
  function dialog(action: Action) {
    confirmed.current = list;
    opener.current = document.activeElement as HTMLElement;
    message("");
    notify("");
    open(action);
  }
  function close() {
    open(undefined);
    requestAnimationFrame(() => {
      (opener.current?.isConnected ? opener.current : heading.current)?.focus({
        preventScroll: true,
      });
    });
  }
  async function erase() {
    if (busy || !list || action?.mode !== "delete") return;
    const item = action.item;
    pending(true);
    message("");
    try {
      await remove(
        item ? "/" + item.id : "?revision_id=" + confirmed.current!.revision,
      );
      video.forget(item?.id);
      if (!item || item.kind === "image") forgetImage(item?.id);
      if (!item || total === 1) set(initial);
      show(undefined);
      refresh();
      notify(
        item ? "Removed " + item.name + " from history" : "History cleared",
      );
      close();
    } catch (e) {
      message(
        e instanceof Error ? e.message : "Delete failed. Please try again.",
      );
    } finally {
      pending(false);
    }
  }
  const empty = failed || !list || !total;
  const current = list?.page ?? 1;
  return (
    <div className="ia hs">
      <div className="ia-heading ia-split">
        <div>
          <div className="ia-row">
            <h1 tabIndex={-1} ref={heading}>
              History
            </h1>
            {!empty && <b className="hs-total">{total}</b>}
          </div>
          <p>Review completed analyses from this session.</p>
        </div>
        {!empty && (
          <button className="ia-btn" onClick={() => dialog({ mode: "delete" })}>
            <Trash2 />
            Clear history
          </button>
        )}
      </div>
      <section className="hs-card">
        {empty ? (
          <div className="hs-empty" role="status">
            <div className="ia-symbol">
              {failed ? (
                <CloudOff />
              ) : list ? (
                <History />
              ) : (
                <LoaderCircle className="ia-spin" />
              )}
            </div>
            {failed ? (
              <>
                <h2>History unavailable</h2>
                <p>
                  We could not load this session. Your results may still be
                  available.
                </p>
                <button className="ia-btn primary" onClick={refresh}>
                  <RefreshCw />
                  Try again
                </button>
              </>
            ) : list ? (
              <>
                <h2>No analyses yet</h2>
                <p>Analyze an image or video to see its results here.</p>
                <div className="ia-row">
                  <Link className="ia-btn primary" to="/image">
                    <Image />
                    Analyze image
                  </Link>
                  <Link className="ia-btn" to="/video">
                    <Video />
                    Analyze video
                  </Link>
                </div>
              </>
            ) : (
              <p>Loading history…</p>
            )}
          </div>
        ) : (
          <>
            <div className="hs-tools ia-split">
              <div className="hs-tabs" role="group" aria-label="Result type">
                {(
                  [
                    ["all", "All", Layers, total],
                    ["image", "Images", Image, list.images],
                    ["video", "Videos", Video, total - list.images],
                  ] as const
                ).map(([key, title, Icon, count]) => (
                  <button
                    key={key}
                    aria-pressed={kind === key}
                    onClick={() => change({ kind: key })}
                  >
                    <Icon />
                    {title} {count}
                  </button>
                ))}
              </div>
              <div className="ia-row hs-search">
                <div>
                  <Search />
                  <input
                    placeholder="Search by file name"
                    aria-label="Search by file name"
                    value={q}
                    onChange={(e) => change({ q: e.target.value })}
                  />
                  {q && (
                    <button
                      title="Clear search"
                      aria-label="Clear search"
                      onClick={() => change({ q: "" })}
                    >
                      <X />
                    </button>
                  )}
                </div>
                <Sort value={sort} change={(sort) => change({ sort })} />
              </div>
            </div>
            {!list.matched ? (
              <div className="hs-empty" role="status">
                <div className="ia-symbol">
                  <FileSearch />
                </div>
                <h2>No matching results</h2>
                <p>
                  {q
                    ? "No files match “" + q + "” in this selection."
                    : "No results match the selected filters."}
                </p>
                <button
                  className="ia-btn primary"
                  onClick={() => (q ? change({ q: "" }) : set(initial))}
                >
                  <X />
                  {q ? "Clear search" : "Reset filters"}
                </button>
              </div>
            ) : (
              <>
                <div role="table" aria-label="Analysis history">
                  <div className="hs-row hs-labels" role="row">
                    {[
                      "File" + (sort === "name" ? " ↑" : ""),
                      "Analyzed" +
                        (sort === "name"
                          ? ""
                          : sort === "newest"
                            ? " ↓"
                            : " ↑"),
                      "Result",
                      "Detected classes",
                      "Actions",
                    ].map((label) => (
                      <span role="columnheader" key={label}>
                        {label}
                      </span>
                    ))}
                  </div>
                  {list.items.map((item) => (
                    <Row item={item} key={item.id} open={dialog} />
                  ))}
                </div>
                <div className="ia-split hs-footer">
                  <small>
                    {pages > 1
                      ? (current - 1) * 5 +
                        1 +
                        "–" +
                        Math.min(current * 5, list.matched) +
                        " of " +
                        list.matched +
                        " results"
                      : list.matched + " of " + total + " results"}
                  </small>
                  {pages > 1 ? (
                    <div className="ia-row">
                      <button
                        className="hs-icon"
                        aria-label="Previous page"
                        title="Previous page"
                        disabled={current === 1}
                        onClick={() => change({ page: current - 1 })}
                      >
                        <ChevronLeft />
                      </button>
                      {Array.from({ length: pages }, (_, i) => i + 1)
                        .filter(
                          (n) =>
                            Math.abs(n - current) <= 2 ||
                            n === 1 ||
                            n === pages,
                        )
                        .map((n) => (
                          <button
                            key={n}
                            className="hs-icon"
                            aria-current={current === n ? "page" : undefined}
                            onClick={() => change({ page: n })}
                          >
                            {n}
                          </button>
                        ))}
                      <button
                        className="hs-icon"
                        aria-label="Next page"
                        title="Next page"
                        disabled={current === pages}
                        onClick={() => change({ page: current + 1 })}
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  ) : (
                    (kind !== "all" || q || sort !== "newest") && (
                      <button className="ia-link" onClick={() => set(initial)}>
                        Reset filters
                      </button>
                    )
                  )}
                </div>
              </>
            )}
          </>
        )}
      </section>
      {action?.mode === "delete" && list && (
        <Confirm
          item={action.item}
          list={confirmed.current!}
          busy={busy}
          error={error}
          close={() => {
            close();
            refresh();
          }}
          submit={erase}
        />
      )}
      {action && action.mode !== "delete" && (
        <Inspect
          item={action.item}
          action={action.mode}
          close={close}
          save={() => open({ mode: "download", item: action.item })}
          started={(name) => notify("Download started · " + name)}
          choose={() => {
            video.clear();
            navigate("/video");
          }}
        />
      )}
      {notice && (
        <div className="hs-toast" role="status">
          <CircleCheck />
          <span>{notice}</span>
          <button
            type="button"
            title="Dismiss"
            aria-label="Dismiss"
            onClick={() => notify("")}
          >
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
