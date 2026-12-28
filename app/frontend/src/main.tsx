import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Routes, Route, Link } from "react-router";
import { LayoutDashboard, Image, Video, History } from "lucide-react";
import { ModelStatus } from "./components/ModelStatus";
import { Overview } from "./Overview";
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
        <ModelStatus />
      </header>
      <main>
        <Routes>
          {pages.map(({ path, title }) => (
            <Route
              key={path}
              path={path}
              element={
                path === "/" ? (
                  <Overview />
                ) : (
                  <h1 className="mx-[5vw] mt-6 font-heading text-3xl font-bold">
                    {title}
                  </h1>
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
