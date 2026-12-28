import { Image, Video, ScanLine } from "lucide-react";
import { Link } from "react-router";

const samples = [
  ["longitudinal", "Longitudinal crack", "#3B82F6"],
  ["transverse", "Transverse crack", "#8B5CF6"],
  ["alligator", "Alligator crack", "#F97316"],
  ["other", "Other corruption", "#EAB308"],
  ["pothole", "Pothole", "#EF4444"],
  ["clear", "Clear road", "#94A3B8"],
];
let firstVisit = true;
function Illustration() {
  return (
    <div aria-hidden className="detect pointer-events-none">
      <div className="box crack">
        <span>Longitudinal crack</span>
      </div>
      <div className="box pothole">
        <span>Pothole</span>
      </div>
      <span className="illus">Illustrative example</span>
      {firstVisit && (
        <div
          className="scan"
          onAnimationStart={() => {
            firstVisit = false;
          }}
        />
      )}
    </div>
  );
}
export function Overview() {
  return (
    <>
      <section className="hero">
        <div className="photo" />
        <div className="copy">
          <div className="cap">
            <ScanLine />
            Road Damage Detection
          </div>
          <h1>
            See Beyond
            <br />
            the <span className="text-[#70aeff]">Surface.</span>
          </h1>
          <p>
            Detect five types of road damage in photos and videos.
            <br />
            Review each detection and export your results.
          </p>
          <div className="actions">
            <Link to="/image">
              <Image />
              Analyze image
            </Link>
            <Link to="/video">
              <Video />
              Analyze video
            </Link>
          </div>
        </div>
        <Illustration />
      </section>
      <section className="samples">
        <div className="flex items-center justify-between">
          <h2>Try a sample</h2>
          <span className="hint">
            Select an image to open it in Image Analysis.
          </span>
        </div>
        <div className="cards">
          {samples.map(([id, label, color], i) => (
            <Link className="card" key={id} to={"/image?sample=" + id}>
              <div
                className="thumb"
                style={{
                  backgroundPosition:
                    (i % 3) * 50 + "% " + Math.floor(i / 3) * 100 + "%",
                }}
              />
              <div className="label">
                <span className="dot" style={{ backgroundColor: color }} />
                {label}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
