import { useState } from "react";
import { gamePath } from "../navigation.js";
import type { Navigate } from "../navigation.js";
import { useGamePreferences } from "../preferences.js";
import { SceneFrame } from "../ui/SceneFrame.js";
import { TavernBackdrop } from "../ui/TavernBackdrop.js";
import { GameDialog } from "../ui/GameDialog.js";
import { Settings } from "../ui/Settings.js";

export default function MainMenuScene({ navigate }: { navigate: Navigate }) {
  const [panel, setPanel] = useState<"settings" | "about" | null>(null);
  const { recent } = useGamePreferences();
  return <SceneFrame label="主菜单" className="gs-main-menu">
    <TavernBackdrop/>
    <div className="gs-menu-content"><div className="gs-wordmark"><span className="gs-wordmark-star" aria-hidden="true">✦</span><h1>A 镇酒馆</h1></div>
      <nav className="gs-menu-buttons" aria-label="主菜单选项">
        <button className="gs-menu-option gs-primary" onClick={() => navigate("/games")}>进入酒馆</button>
        {recent && <button className="gs-menu-option" onClick={() => navigate(gamePath(recent.kind, recent.sessionId))}>继续观战</button>}
        <button className="gs-menu-option" onClick={() => setPanel("settings")}>设置</button>
        <button className="gs-menu-option" onClick={() => setPanel("about")}>关于</button>
      </nav>
    </div>
    {panel && <GameDialog title={panel === "settings" ? "设置" : "关于酒馆"} onClose={() => setPanel(null)}>
      {panel === "settings" ? <Settings/> : <div className="gs-dialog-copy"><p>Agent 入局，人类观战。</p><p>当前来客由本地脚本驱动，OpenClaw 尚未接入。筹码仅用于游戏。</p></div>}
    </GameDialog>}
  </SceneFrame>;
}
