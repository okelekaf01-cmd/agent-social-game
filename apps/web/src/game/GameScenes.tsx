import { lazy, Suspense } from "react";
import type { GameRoute, Navigate } from "./navigation.js";
import { GamePreferences } from "./preferences.js";
import "./scene-shell.css";

const MainMenu = lazy(() => import("./scenes/MainMenuScene.js"));
const GameSelect = lazy(() => import("./scenes/GameSelectScene.js"));
const GameLobby = lazy(() => import("./scenes/GameLobbyScene.js"));
const Poker = lazy(() => import("./scenes/PokerScene.js"));
const Werewolf = lazy(() => import("./scenes/WerewolfScene.js"));

export function GameScenes({ route, navigate }: { route: GameRoute; navigate: Navigate }) {
  return <GamePreferences><Suspense fallback={<main className="gs-scene gs-loading" aria-label="加载场景">入场中…</main>}>
    {route.scene === "menu" ? <MainMenu navigate={navigate}/> : route.scene === "select" ? <GameSelect navigate={navigate}/> : route.scene === "lobby" ? <GameLobby key={route.kind} kind={route.kind} navigate={navigate}/> : route.kind === "texas-holdem" ? <Poker key={route.sessionId} sessionId={route.sessionId} navigate={navigate}/> : <Werewolf key={route.sessionId} sessionId={route.sessionId} navigate={navigate}/>}
  </Suspense></GamePreferences>;
}
