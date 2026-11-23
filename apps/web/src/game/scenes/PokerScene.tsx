import type { Navigate } from "../navigation.js";
import { MatchScene } from "./MatchScene.js";
import { PokerBoard } from "../poker/PokerBoard.js";

export default function PokerScene({ sessionId, navigate }: { sessionId: string; navigate: Navigate }) {
  return <MatchScene kind="texas-holdem" sessionId={sessionId} navigate={navigate} Board={PokerBoard}/>;
}
