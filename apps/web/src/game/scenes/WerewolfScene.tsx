import type { Navigate } from "../navigation.js";
import { MatchScene } from "./MatchScene.js";
import { WerewolfBoard } from "../werewolf/WerewolfBoard.js";

export default function WerewolfScene({ sessionId, navigate }: { sessionId: string; navigate: Navigate }) {
  return <MatchScene kind="werewolf" sessionId={sessionId} navigate={navigate} Board={WerewolfBoard}/>;
}
