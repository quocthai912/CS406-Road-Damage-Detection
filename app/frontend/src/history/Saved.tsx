import { useEffect, useEffectEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { SavedImageAnalysis } from "../image/ImageAnalysis";
import { VideoAnalysis } from "../video/VideoAnalysis";
import type { useAnalysis } from "../image/useAnalysis";
import type { useVideo } from "../video/useVideo";
import type { useModel } from "../useModel";
import type { Job } from "../video/types";
import { loadImage, request, root, type Detail, type SavedImage } from "./api";

export function Saved({
  model,
  video,
  kind,
  image,
}: {
  image: ReturnType<typeof useAnalysis>;
  model: ReturnType<typeof useModel>;
  video: ReturnType<typeof useVideo>;
  kind: "image" | "video";
}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, set] = useState<SavedImage | Job | null>();
  // If an analysis was in flight when review began, keep it as the current
  // session even when it finishes before the saved media has loaded.
  const [reviewOnly] = useState(() =>
    kind === "image"
      ? image.pending || image.decoding
      : !!(video.active || video.transfer || video.sending),
  );
  const present = useEffectEvent((value: SavedImage | Job) => {
    if (
      !reviewOnly &&
      ("source" in value ? image.openSaved(value) : video.openSaved(value))
    ) {
      navigate("/" + kind, { replace: true });
    } else {
      set(value);
    }
  });
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    set(undefined);
    async function open() {
      const detail = await request<Detail>(root + "/" + id, signal);
      if (
        !detail.available ||
        detail.kind !== kind ||
        (detail.kind === "video" && !detail.metadata)
      )
        throw Error();
      const value =
        detail.kind === "image"
          ? await loadImage(detail, signal)
          : detail.result;
      if (!signal.aborted) present(value);
    }
    open().catch(() => {
      if (!signal.aborted) set(null);
    });
    return () => controller.abort();
  }, [id, kind]);
  if (!data)
    return (
      <div className="ia">
        <h1 className="ia-heading ia-row">
          {kind === "image" ? "Image" : "Video"} Analysis
        </h1>
        <div className="ia-panel ia-row" role="status">
          {data === null
            ? "Saved result unavailable."
            : "Opening saved result…"}
          <Link className="ia-link" to="/history">
            Back to history
          </Link>
        </div>
      </div>
    );
  if ("source" in data)
    return (
      <SavedImageAnalysis
        key={data.result.id}
        model={model}
        saved={data}
        active={image}
      />
    );
  const busy = !!(video.active || video.transfer);
  return (
    <VideoAnalysis
      model={model}
      video={{
        ...video,
        active: undefined,
        transfer: undefined,
        source: data.video,
        job: data,
        previous: undefined,
        error: undefined,
        lost: false,
        settings: data.config,
        clear: () => {
          if (!busy) video.clear();
          navigate("/video");
        },
        run: async (settings) => {
          if (!busy) {
            void video.run(settings, data);
            navigate("/video", { replace: true });
          }
        },
      }}
      reviewingWhileBusy={busy}
    />
  );
}
