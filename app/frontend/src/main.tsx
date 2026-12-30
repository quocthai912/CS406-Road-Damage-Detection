import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Routes, Route, Link } from "react-router";
import { LayoutDashboard, Image, Video, History } from "lucide-react";
import { ModelStatus } from "./components/ModelStatus";
import { Overview } from "./Overview";
import { ImageAnalysis } from "./image/ImageAnalysis";
import { VideoAnalysis } from "./video/VideoAnalysis";
import { useAnalysis } from "./image/useAnalysis";
import { useVideo } from "./video/useVideo";
import { HistoryPage } from "./history/HistoryPage";
import { Saved } from "./history/Saved";
import { useModel } from "./useModel";
import "./theme.css";
import "./overview.css";
import "./model.css";

const pages = [
  { path: "/", title: "Overview", icon: LayoutDashboard },
  { path: "/image", title: "Image Analysis", icon: Image },
  { path: "/video", title: "Video Analysis", icon: Video },
  { path: "/history", title: "History", icon: History },
];
function App() {
  const model = useModel();
  const video = useVideo();
  const image = useAnalysis(model.state === "ready");
  return (
    <BrowserRouter>
      <header className="flex items-center justify-between bg-white">
        <Link to="/">
          <img src="/horizontal-light.svg" alt="RoadVision" />
        </Link>
        <nav aria-label="Main" className="flex items-center h-full">
          {pages.map(({ path, title, icon: Icon }) => (
            <NavLink key={path} to={path} className="nav">
              <Icon />
              {title}
            </NavLink>
          ))}
        </nav>
        <ModelStatus model={model} />
      </header>
      <main>
        <Routes>
          <Route
            path="/image/:id"
            element={
              <Saved model={model} video={video} kind="image" image={image} />
            }
          />
          <Route
            path="/video/:id"
            element={
              <Saved model={model} video={video} image={image} kind="video" />
            }
          />
          {pages.map(({ path, title }) => (
            <Route
              key={path}
              path={path}
              element={
                path === "/" ? (
                  <Overview />
                ) : path === "/image" ? (
                  <ImageAnalysis model={model} session={image} />
                ) : path === "/video" ? (
                  <VideoAnalysis model={model} video={video} />
                ) : path === "/history" ? (
                  <HistoryPage video={video} forgetImage={image.forget} />
                ) : (
                  <h1 className="page-title">{title}</h1>
                )
              }
            />
          ))}
        </Routes>
      </main>
    </BrowserRouter>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
