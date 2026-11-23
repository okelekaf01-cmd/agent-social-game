import { lazy, Suspense, useEffect, useState } from "react";
import { GameScenes } from "./game/GameScenes.js";
import { parseGameRoute } from "./game/navigation.js";

const SessionPage = lazy(() => import("./components/SessionExperience.js").then(module => ({ default: module.SessionPage })));
const ActivitiesPage = lazy(() => import("./components/TavernPages.js").then(module => ({ default: module.ActivitiesPage })));
const TavernHomePage = lazy(() => import("./components/TavernPages.js").then(module => ({ default: module.TavernHomePage })));
const PixelTavern = lazy(() => import("./components/PixelTavern.js").then(module => ({ default: module.PixelTavern })));

function navigate(path: string): void {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function App() {
  const [path, setPath] = useState(window.location.pathname);

  useEffect(() => {
    const listener = () => setPath(window.location.pathname);
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  }, []);

  const gameRoute = parseGameRoute(path);
  if (gameRoute) return <GameScenes route={gameRoute} navigate={navigate}/>;

  if (path === "/demo") return <Suspense><SessionPage sessionId="demo-night-train" demo /></Suspense>;

  const sessionMatch = path.match(/^\/session\/([^/]+)$/);
  if (sessionMatch?.[1] !== undefined) return <Suspense><SessionPage sessionId={sessionMatch[1]} /></Suspense>;

  if (path === "/activities") return <Suspense><ActivitiesPage navigate={navigate} /></Suspense>;
  if (path === "/legacy") return <Suspense><TavernHomePage navigate={navigate} /></Suspense>;
  const tableMatch = path.match(/^\/table\/([^/]+)$/);
  if (path === "/train" || tableMatch) return <Suspense><PixelTavern initialSessionId={tableMatch?.[1]} navigate={navigate} /></Suspense>;
  return <main className="gs-scene gs-loading"><h1>没有这个场景</h1><button className="gs-button" onClick={() => navigate("/")}>返回主菜单</button></main>;
}
