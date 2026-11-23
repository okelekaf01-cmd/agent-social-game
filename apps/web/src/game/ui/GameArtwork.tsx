import type { GameKind } from "../../../../../packages/scenarios/table-games/src/types.js";

export function GameArtwork({ kind }: { kind: GameKind }) {
  return <svg viewBox="0 0 360 280" aria-hidden="true" shapeRendering="crispEdges" className="gs-game-art">
    {kind === "texas-holdem" ? <>
      <ellipse cx="180" cy="208" rx="146" ry="41" fill="#172e28"/>
      <path fill="#876340" d="M20 196h320v17H20z"/><path fill="#3d6d51" d="M26 187h308v13H26z"/>
      <g transform="rotate(-15 145 140)"><path fill="#152b2b" d="M91 39h98v142H91z"/><path fill="#eedfbd" d="M85 33h98v142H85z"/><path fill="#233b33" d="M101 48h16v20h-16zM120 95h28v20h-28zM109 114h50v15h-50zM118 129h32v10h-32zM129 138h10v11h-10z"/></g>
      <g transform="rotate(14 213 140)"><path fill="#152b2b" d="M183 45h98v142h-98z"/><path fill="#f5e8c9" d="M177 39h98v142h-98z"/><path fill="#ad564e" d="M190 53h16v20h-16zM206 91h14v8h-14zM231 91h14v8h-14zM198 100h54v19h-54zM206 119h38v11h-38zM216 130h18v11h-18z"/></g>
      <path fill="#d7ae69" d="M70 194h37v9H70zM76 182h37v9H76zM70 170h37v9H70zM260 196h36v9h-36zM264 184h36v9h-36z"/>
    </> : <>
      <path fill="#aaacc1" d="M159 19h66v10h17v57h-17v15h-66V86h-17V34h17z"/><path fill="#302d46" d="M192 17h55v68h-55z"/>
      <path fill="#455650" d="M10 136h34v-34h27v34h27v126H10zM267 119h25V90h22v29h24v143h-71z"/>
      <path fill="#202f33" d="M22 139h34v-41h24v41h28v123H22zM260 127h26V89h22v38h28v135h-76z"/>
      <path fill="#947fa2" d="M106 66h25v39h97V66h25v150h-23v26H129v-26h-23z"/><path fill="#302a42" d="M119 89h16v23h-16zM224 89h16v23h-16zM133 139h27v19h-27zM201 139h27v19h-27z"/>
      <path fill="#e2b977" d="M139 145h15v7h-15zM207 145h15v7h-15z"/><path fill="#e7d8bd" d="M146 183h66v27h-66zM157 210h45v18h-45z"/>
      <path fill="#2e2b41" d="M169 181h22v15h-22zM156 205h48v7h-48z"/>
      <path fill="#17272d" d="M91 242h179v28H91z"/>
    </>}
  </svg>;
}
