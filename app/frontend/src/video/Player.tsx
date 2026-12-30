import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  EyeOff,
  FileVideo,
  Film,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Scan,
  Settings2,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { labels } from "../image/types";
import { clamp } from "../image/geometry";
import type { Job, Video } from "./types";
import { clock } from "./timeline";
import { Overlay } from "./Overlay";
import { SeekBar } from "./SeekBar";
import { VideoSummary } from "./VideoSummary";
import { useFrames } from "./useFrames";
import { PlaybackSpeed } from "./PlaybackSpeed";
import "./player.css";

type Props = {
  source: Video;
  job?: Job;
  locked?: boolean;
  onSettings?: () => void;
};

export function Player({ source, job, locked = false, onSettings }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const player = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [full, setFull] = useState(false);
  const [boxes, setBoxes] = useState(true);
  const [filters, setFilters] = useState(() => labels.map(() => true));
  const [selected, select] = useState<string>();
  const [hovered, hover] = useState<string>();
  const [muted, setMuted] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [error, setError] = useState(false);
  const { index, frame, timeline, failed, retry } = useFrames(
    source.id,
    job?.id,
    time,
    locked,
  );
  const url = "/api/video/" + source.id + "/media";
  const items = frame?.detections.filter((d) => filters[d.class_id]) ?? [];
  const active = items.find((d) => d.id === (hovered ?? selected))?.id;
  const interaction = {
    active,
    selected,
    onHover: hover,
    onSelect(id: string) {
      ref.current?.pause();
      select(selected === id ? undefined : id);
    },
  };
  const { duration, width, height, fps } = source;
  const format =
    width + " × " + height + " · " + Number(fps.toFixed(2)) + " fps";
  const times = timeline?.timestamps;
  const hasHits = !!job?.stats?.total_detections;

  useLayoutEffect(() => {
    select(undefined);
    hover(undefined);
  }, [index, filters]);
  useEffect(() => {
    const el = ref.current!;
    if (locked) {
      el.pause();
      if (el.currentTime) el.currentTime = 0;
      return;
    }
    if (!playing) return;
    // Prefer the presented frame to the playback clock, which can run ahead.
    if (typeof el.requestVideoFrameCallback === "function") {
      const present: VideoFrameRequestCallback = (_, data) => {
        if (!el.paused && !el.seeking) setTime(data.mediaTime);
        id = el.requestVideoFrameCallback(present);
      };
      let id = el.requestVideoFrameCallback(present);
      return () => el.cancelVideoFrameCallback(id);
    }
    function update() {
      if (!el.paused && !el.seeking) setTime(el.currentTime);
      id = requestAnimationFrame(update);
    }
    let id = requestAnimationFrame(update);
    return () => cancelAnimationFrame(id);
  }, [playing, locked]);
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === player.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  function fullscreen() {
    if (document.fullscreenElement === player.current)
      void document.exitFullscreen();
    else if (full) setFull(false);
    else if (player.current?.requestFullscreen)
      void player.current.requestFullscreen().catch(() => setFull(true));
    else setFull(true);
  }
  function toggle() {
    const el = ref.current!;
    if (!el.paused) {
      el.pause();
      return;
    }
    if (ended) seek(0);
    void el.play().catch((e) => {
      if (e.name !== "AbortError") setError(true);
    });
  }
  function seek(t: number) {
    const el = ref.current!;
    if (!el.readyState) return;
    select(undefined);
    setEnded(false);
    el.currentTime = clamp(t, 0, duration);
  }
  function step(delta: number) {
    if (!times || playing) return;
    const i = clamp(index + delta, 0, times.length - 1);
    const t = times[i];
    // Land just inside this presentation interval, avoiding rounding back
    // to the previous frame at the exact PTS boundary.
    seek(
      t === 0 ? 0 : t + Math.min(0.001, ((times[i + 1] ?? duration) - t) / 2),
    );
  }
  function key(e: KeyboardEvent) {
    if (locked || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented)
      return;
    switch (e.key) {
      case "Escape":
        if (full) fullscreen();
        else select(undefined);
        break;
      case " ":
        if (e.target instanceof HTMLButtonElement) return;
        toggle();
        break;
      case "k":
        toggle();
        break;
      case "ArrowLeft":
        playing ? seek(time - 5) : step(-1);
        break;
      case "ArrowRight":
        playing ? seek(time + 5) : step(1);
        break;
      case "Home":
        seek(0);
        break;
      case "End":
        seek(duration);
        break;
      case "f":
        fullscreen();
        break;
      case "m":
        setMuted(!muted);
        break;
      default:
        return;
    }
    e.preventDefault();
  }
  const action = ended ? "Replay" : playing ? "Pause" : "Play";
  const Icon = ended ? RotateCcw : playing ? Pause : Play;

  return (
    <>
      <div
        ref={player}
        className="vp-player ia-panel"
        role="group"
        aria-label="Video player"
        tabIndex={locked ? -1 : 0}
        data-full={full}
        onKeyDown={key}
      >
        <div className="vp-head ia-row">
          <FileVideo />
          <strong title={source.name}>{source.name}</strong>
          {!locked && (
            <small>
              ·{" "}
              {job
                ? "Frame " + (index + 1) + " of " + job.processed
                : format +
                  " · " +
                  Number((source.size / 1e6).toFixed(2)) +
                  " MB"}
            </small>
          )}
          <div className="ia-row">
            {job ? (
              <>
                <button
                  className="ia-btn"
                  onClick={() => {
                    ref.current?.pause();
                    onSettings?.();
                  }}
                >
                  <Settings2 />
                  Settings
                </button>
                {hasHits && (
                  <button
                    className="ia-btn"
                    aria-pressed={boxes}
                    onClick={() => setBoxes(!boxes)}
                  >
                    {boxes ? <Scan /> : <EyeOff />}Boxes
                  </button>
                )}
              </>
            ) : (
              <small>Source video</small>
            )}
          </div>
        </div>
        <div className="vp-stage">
          <video
            ref={ref}
            aria-label={source.name}
            src={url}
            muted={muted}
            playsInline
            preload="auto"
            onError={() => setError(true)}
            onPlay={() => {
              select(undefined);
              setPlaying(true);
              setEnded(false);
            }}
            onPause={(e) => {
              setPlaying(false);
              if (!e.currentTarget.seeking)
                setTime(e.currentTarget.currentTime);
            }}
            onEnded={() => {
              setEnded(true);
              setTime(duration);
              setPlaying(false);
            }}
            onSeeked={(e) => setTime(e.currentTarget.currentTime)}
            onClick={locked ? undefined : toggle}
          />
          {job && boxes && (
            <Overlay source={source} items={items} {...interaction} />
          )}
          {locked ? (
            <strong className="ia-row">
              <Film />
              Source preview
            </strong>
          ) : (
            !playing &&
            (ended || !job) && (
              <button
                className="vp-center"
                aria-label={action + " video"}
                onClick={toggle}
              >
                {ended ? <RotateCcw /> : <Play fill="currentColor" />}
              </button>
            )
          )}
          {(error || failed) && (
            <div className="vp-error" role="alert">
              {error
                ? "Video playback unavailable."
                : "Could not load frame data."}
              <button
                className="ia-btn"
                onClick={() => {
                  if (error) {
                    setError(false);
                    ref.current?.load();
                  }
                  if (failed) retry();
                }}
              >
                Retry
              </button>
            </div>
          )}
        </div>
        {locked ? (
          <div className="ia-row vp-foot">
            <Film />
            <strong>{source.name}</strong>
            <small>
              {clock(duration)} · {format}
            </small>
          </div>
        ) : (
          <div className="vp-controls">
            <SeekBar
              time={time}
              duration={duration}
              timeline={timeline}
              seek={seek}
              url={url}
            />
            <div className="ia-row">
              <button
                title="Previous frame"
                aria-label="Previous frame"
                onClick={() => step(-1)}
                disabled={playing || !times || !index}
              >
                <SkipBack />
              </button>
              <button title={action} aria-label={action} onClick={toggle}>
                <Icon />
              </button>
              <button
                title="Next frame"
                aria-label="Next frame"
                onClick={() => step(1)}
                disabled={playing || !times || index >= times.length - 1}
              >
                <SkipForward />
              </button>
              <b>
                {clock(time)}　/　{clock(duration)}
              </b>
              <PlaybackSpeed
                value={speed}
                change={(rate) => {
                  ref.current!.playbackRate = rate;
                  setSpeed(rate);
                }}
              />
              <button
                aria-label={muted ? "Unmute" : "Mute"}
                title={!source.audio ? "No audio" : muted ? "Unmute" : "Mute"}
                onClick={() => setMuted(!muted)}
                disabled={!source.audio}
              >
                {muted ? <VolumeX /> : <Volume2 />}
              </button>
              <button
                title={full ? "Exit full screen" : "Full screen"}
                aria-label={full ? "Exit full screen" : "Full screen"}
                onClick={fullscreen}
              >
                {full ? <Minimize /> : <Maximize />}
              </button>
            </div>
          </div>
        )}
      </div>
      {job?.stats && (
        <VideoSummary
          {...interaction}
          job={job}
          items={items}
          count={frame?.detections.length}
          time={time}
          filters={filters}
          onFilter={setFilters}
          onSettings={() => {
            ref.current?.pause();
            onSettings?.();
          }}
        />
      )}
    </>
  );
}
