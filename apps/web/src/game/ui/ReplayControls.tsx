import { GameIcon } from "../../components/GamePortrait.js";

export interface ReplayActions {
  step: number | null; count: number; playing: boolean;
  seek: (step: number) => void; toggle: () => void; resume: () => void;
}
export function ReplayControls({ replay }: { replay: ReplayActions }) {
  return <div className="gs-replay-controls" aria-label="回放控制">
    <button className="gs-icon-button" onClick={replay.toggle} disabled={!replay.count} aria-label={replay.playing ? "暂停回放" : "播放回放"}><GameIcon kind={replay.playing ? "pause" : "play"}/></button>
    <input aria-label="回放时间轴" type="range" min="0" max={Math.max(1, replay.count)} value={replay.step ?? replay.count} disabled={!replay.count} onChange={event => replay.seek(Number(event.target.value))}/>
    <span>{replay.step ?? replay.count} / {replay.count}</span>
    <button className="gs-button" onClick={replay.resume} disabled={replay.step === null}>回到当前</button>
  </div>;
}
