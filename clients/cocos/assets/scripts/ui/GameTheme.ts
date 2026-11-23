import { gameArtUrls, loadGameArt } from './GameArt';

export function decorateGameControl(button:HTMLButtonElement,label:string){
  if(/我的 Agent|查看 Agent 主页/.test(label))button.dataset.gameIcon='agent';
  else if(/设置|隐私/.test(label))button.dataset.gameIcon='settings';
  else if(/观战|回放/.test(label))button.dataset.gameIcon='watch';
}
/** Shared visual treatment only: native form semantics and business handlers stay intact. */
export function installGameTheme(root:HTMLElement){
  const style=document.createElement('style');
  const s=':is(.tavern-auth,.tavern-social)';
  style.textContent=`
    ${s}{--game-ivory:#eee4cf;--game-mint:#a5ddbd;color:var(--game-ivory)}
    ${s} h1,${s} h2{font-family:SimSun,"Songti SC",serif;font-weight:600;letter-spacing:.03em}
    ${s} button{position:relative;border-radius:8px 3px;border:1px solid #d7d4b45c;background:linear-gradient(135deg,#335c49,#1c3f32);color:var(--game-ivory);box-shadow:0 3px 0 #09261e;transition:transform .12s,filter .12s;min-height:44px}
    ${s} button:hover{filter:brightness(1.13);transform:translateY(-1px);background-color:#345e48}
    ${s} button:active{transform:translateY(2px);box-shadow:0 1px 0 #09261e}
    ${s} button.primary{border:0;color:#183e2c;font-weight:600;background-color:#a5ddbd;background-image:var(--game-ticket);background-position:center;background-size:112% 172%;box-shadow:0 4px 0 #09261e;border-radius:12px 4px;padding-left:24px;padding-right:24px}
    ${s}[data-game-art=ready] button.primary{background-color:transparent;box-shadow:none;filter:drop-shadow(0 3px 0 #09261e)}
    ${s}[data-game-art=ready] button.primary:hover{filter:brightness(1.1) drop-shadow(0 3px 0 #09261e)}
    ${s} button:disabled{opacity:.42;filter:saturate(.35);transform:none;box-shadow:none;cursor:default}
    ${s} button[data-game-icon]{padding-left:42px}
    ${s} button[data-game-icon]:before{content:'';position:absolute;left:10px;top:50%;transform:translateY(-50%);width:26px;height:26px;background-image:var(--game-icons);background-size:300% 200%;background-position:50% 0;pointer-events:none}
    ${s} button[data-game-icon=settings]:before{background-position:100% 0}
    ${s} button[data-game-icon=watch]:before{background-position:50% 100%}
    ${s} input,${s} textarea,${s} select{border-color:#cabf975c;border-radius:5px;background-color:#0e2c23;box-shadow:inset 0 2px 5px #061b1740;color:#f2ebdc}
    ${s} :focus-visible{outline:3px solid #a9e8cb!important;outline-offset:4px}
    .tavern-auth header{border-bottom:1px solid #d6cca343}.tavern-auth main{padding-top:38px}.tavern-auth h1{color:#f2e6cc;font-size:38px}
    .tavern-auth .modes button{box-shadow:none;border:0;border-bottom:2px solid transparent;border-radius:0;background:none;font-weight:400;padding:6px 0}
    .tavern-auth .modes button[aria-pressed=true]{border-color:#c7d6b0;color:#f2e6cc}
    .tavern-auth header span{font-family:SimSun,serif;letter-spacing:.15em}.tavern-auth header span:before{content:'◇';color:#b4d7b8;margin-right:12px}
    .tavern-social header{border-bottom-color:#d6cca343}.tavern-social header h2{font-size:26px;color:#f2e6cc}
    .tavern-social nav{border-right-color:#d6cca32c}.tavern-social nav button{border:0;border-radius:3px;background:none;box-shadow:none;min-height:48px}
    .tavern-social nav button[aria-current=page]{background:#e6e0c6;color:#193e2e;box-shadow:inset 3px 0 0 #8bc8a6}
    .tavern-social nav button[aria-current=page][data-game-icon]:before{filter:brightness(.7)}
    .tavern-social .portrait{box-shadow:0 0 0 3px #dfdec14d,0 0 0 7px #1b4536,0 8px 18px #081d1740}
    .tavern-social .agent-hero .portrait{box-shadow:0 0 0 5px #d8d3ae88,0 0 0 12px #214d3a,0 18px 40px #061b1755}
    .tavern-social .profile-name,.tavern-social .agent-name{color:#f2e6cc}
    .tavern-social button.text-link{background:none;border:0;border-radius:0;box-shadow:none;color:#d6ddbd;padding-left:0}
    .tavern-social button.text-link:before{display:none}.tavern-social .agent-secondary{gap:24px}
    .tavern-social summary{color:#d6ddbd}.tavern-social .plain-row,.tavern-social .card,.tavern-social .agent-section-head{border-color:#d6cca32c}
    .tavern-social .message.mine{border-color:#c4d9af80}.tavern-social .chat-form{background:#163b2d}
    @media(max-width:700px){.tavern-social nav button[data-game-icon]{padding-left:3px}.tavern-social nav button[data-game-icon]:before{display:none}.tavern-social nav button{font-size:13px}.tavern-social header h2{font-size:23px}.tavern-auth h1{font-size:32px}}
    @media(prefers-reduced-motion:reduce){${s} button{transition:none}${s} button:hover{transform:none}}
  `;
  root.append(style);
  void loadGameArt().then(()=>{if(!root.isConnected)return;const urls=gameArtUrls();if(urls.ticket)root.dataset.gameArt='ready';if(urls.ticket)root.style.setProperty('--game-ticket','url('+JSON.stringify(urls.ticket)+')');if(urls.icons)root.style.setProperty('--game-icons','url('+JSON.stringify(urls.icons)+')');});
}
