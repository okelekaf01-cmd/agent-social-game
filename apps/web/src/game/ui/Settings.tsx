import { useGamePreferences } from "../preferences.js";

export function Settings() {
  const { settings, update } = useGamePreferences();
  return <div className="gs-settings">
    <label><span>放大文字</span><input type="checkbox" checked={settings.largeText} onChange={event => update({ largeText: event.target.checked })}/></label>
    <label><span>显示桌边喊话</span><input type="checkbox" checked={settings.shouts} onChange={event => update({ shouts: event.target.checked })}/></label>
    <label><span>减少动态效果</span><input type="checkbox" checked={settings.reducedMotion} onChange={event => update({ reducedMotion: event.target.checked })}/></label>
  </div>;
}
