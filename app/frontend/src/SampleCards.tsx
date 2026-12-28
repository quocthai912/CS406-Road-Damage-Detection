import { Link } from "react-router";
import { samples } from "./image/types";

export function SampleCards({
  onPick,
}: {
  onPick?: (sample: (typeof samples)[number]) => void;
}) {
  return (
    <div className="cards">
      {samples.map((sample) => {
        const { id, label, color, src } = sample;
        const content = (
          <>
            <img className="thumb" src={src} alt="" />
            <div className="label">
              <span className="dot" style={{ backgroundColor: color }} />
              {label}
            </div>
          </>
        );
        return onPick ? (
          <button className="card" key={id} onClick={() => onPick(sample)}>
            {content}
          </button>
        ) : (
          <Link className="card" key={id} to={"/image?sample=" + id}>
            {content}
          </Link>
        );
      })}
    </div>
  );
}
