import { installGameTheme, decorateGameControl } from './GameTheme';
import { ensureProfile, finishAccountChange, refreshProfile } from '../net/PlayerClient';
import { ApiError, request } from '../net/TableClient';
import type { PlayerProfile, PlayerRoom, AgentHomeView } from '../net/SeatView';
import type { SocialInbox, SocialState, SocialPerson, SocialPlayerPage, SocialThread, SocialPurpose, SocialAgentRequest, SocialMessage } from '../net/Social';
import { loadPokerAssets, pokerDomArtwork } from './poker/PokerAssets';

// Native form controls keep password managers, keyboard focus and mobile scrolling usable over the Cocos canvas.
export function openSocialPanel(onRoom: (room: { roomCode: string; kind: 'texas-holdem' | 'werewolf' }) => void, sessionId?: string, onClose?: () => void, initialPage?:'profile'|'requests'|'friends'|'privacy'|'agent'|'letters', agentActions?:{manageAgent:()=>void;play:()=>void;login:()=>void}): () => void {
  let closed = false, busy = false, reading = false;
  let profile: PlayerProfile | null = null, inbox: SocialInbox = { recommendations: [], friendships: [], invites: [] };
  let tab: 'agent' | 'profile' | 'messages' | 'requests' | 'privacy' | 'letters' | 'friends' | 'invites' | 'account' = 'account';
  let agentHome:AgentHomeView|null=null;
  let socialState:SocialState|null=null, inspected:string|null=null, personal:SocialPlayerPage|null=null;
  let chatId:string|null=null, chat:SocialThread|null=null, older:SocialMessage[]=[], friendMode:'friends'|'recent'='friends', recentPeople:SocialPerson[]=[];
  const drafts:Record<string,string>={},messageKeys:Record<string,{text:string;key:string}>={};
  let snapshot = '', timer: ReturnType<typeof setTimeout> | null = null;
  const abort = new AbortController(), prior = document.activeElement as HTMLElement | null;
  const shade = document.createElement('div'); shade.className = 'tavern-social';
  shade.innerHTML = `<style>
    .tavern-social{position:fixed;inset:0;z-index:1100;display:grid;place-items:center;padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom));box-sizing:border-box;background:rgba(5,16,14,.88);color:#edf2eb;font:16px/1.6 "Microsoft YaHei",sans-serif}
    .tavern-social *{box-sizing:border-box}.tavern-social{text-align:left}.tavern-social .window{width:min(700px,100%);max-height:100%;display:flex;flex-direction:column;border:1px solid #486055;border-radius:18px;background:#253b33;overflow:hidden}
    .tavern-social header{padding:20px 24px 12px;display:flex;align-items:center;justify-content:space-between;gap:12px}.tavern-social h2{font-size:23px;font-weight:500;margin:0}.tavern-social h3{font-size:19px;font-weight:500;margin:0 0 8px}.tavern-social p{margin:8px 0;overflow-wrap:anywhere;white-space:pre-wrap}
    .tavern-social nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;padding:0 20px 12px;border-bottom:1px solid #486055}.tavern-social nav button{white-space:nowrap}.tavern-social main{overflow:auto;padding:20px 24px;overscroll-behavior:contain;min-height:180px}.tavern-social .status{padding:0 24px 16px;color:#a9e4cb;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
    .tavern-social button{min-height:44px;padding:9px 16px;border:1px solid transparent;border-radius:10px;background:#37514b;color:#edf2eb;font:inherit;cursor:pointer;touch-action:manipulation}.tavern-social button:hover{background:#47685f}.tavern-social button:active{background:#54796e}.tavern-social button.primary,.tavern-social button[aria-current=page]{background:#8de2c0;color:#173b31}.tavern-social button:disabled{opacity:.5;cursor:default}.tavern-social button:focus-visible,.tavern-social input:focus-visible{outline:3px solid #b5f1d8;outline-offset:2px}
    .tavern-social .muted{color:#b7c9c1;font-size:16px}.tavern-social .card{padding:16px 0;border-bottom:1px solid #486055}.tavern-social .card:first-child{padding-top:0}.tavern-social .card:last-child{border-bottom:0}.tavern-social .actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}.tavern-social label{display:block;margin:14px 0 6px}.tavern-social input{width:100%;min-height:48px;padding:10px 12px;background:#1d332c;color:#edf2eb;border:1px solid #78958d;border-radius:10px;font:inherit}.tavern-social form{max-width:440px}.tavern-social .quote{font-size:18px;margin:12px 0;color:#edf2eb}
    @media(max-width:480px){.tavern-social header{padding:16px}.tavern-social main{padding:16px}.tavern-social nav{padding:0 10px 10px;gap:4px}.tavern-social nav button{font-size:14px;padding:9px 2px}.tavern-social h2{font-size:21px}.tavern-social .status{padding:0 16px 12px}}
  </style><section class="window" role="dialog" aria-modal="true" aria-label="好友与账号"><header><h2>好友与账号</h2></header><nav aria-label="社交导航"></nav><main></main><p class="status" role="status" aria-live="polite"></p></section>`;
  const appearance=document.createElement('style');appearance.textContent=`
    .tavern-social{padding:0;background:#132d24}.tavern-social .window{width:100%;height:100%;max-height:100%;border:0;border-radius:0;background:#153329 center/cover;display:grid;grid-template-columns:184px minmax(0,1fr);grid-template-rows:82px minmax(0,1fr) auto}
    .tavern-social header{grid-column:1/-1;border-bottom:1px solid #b2d3bf28;padding:18px 32px}.tavern-social header h2{font-size:22px}
    .tavern-social nav{grid-column:1;grid-row:2/4;display:flex;flex-direction:column;gap:8px;overflow:auto;padding:22px 18px;border:0;border-right:1px solid #b2d3bf28}
    .tavern-social nav button{text-align:left;flex-shrink:0;background:none;border-radius:4px}.tavern-social main{grid-column:2;grid-row:2;min-width:0;padding:32px 40px}.tavern-social .status{grid-column:2;grid-row:3;padding:8px 40px 16px;font-size:15px}
    .tavern-social button{border-radius:5px;background:#bfd9cd12}.tavern-social button.primary,.tavern-social button[aria-current=page]{background:#94d9b8;color:#15372a}.tavern-social .card{border-color:#b2d3bf28;padding:24px 0}.tavern-social .actions{margin-top:14px}
    .tavern-social textarea,.tavern-social select{font:inherit;color:inherit;background:#112c24;border:1px solid #718e80;border-radius:5px;padding:10px;max-width:100%}.tavern-social textarea{width:100%;resize:vertical;min-height:60px}.tavern-social textarea:focus-visible,.tavern-social select:focus-visible{outline:2px solid #b5f1d8;outline-offset:2px}
    .tavern-social .person-line{display:flex;align-items:center;gap:18px}.tavern-social .portrait{display:inline-block;flex-shrink:0;border-radius:50%;background-size:300% 200%;background-color:#355447}.tavern-social .profile-name{font-size:36px;margin:0}.tavern-social .profile-signature{font-size:18px}.tavern-social .plain-row{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px 0;border-bottom:1px solid #b2d3bf28}.tavern-social .plain-row .actions{margin:0}
    .tavern-social .message-list{max-width:760px}.tavern-social .message{padding:14px 0;white-space:pre-wrap;overflow-wrap:anywhere}.tavern-social .message.mine{padding-left:30px;border-left:2px solid #94d9b850}.tavern-social .message small{color:#afc1b7}.tavern-social .chat-form{position:sticky;bottom:0;background:#17382d;padding-top:16px;max-width:760px}.tavern-social .chat-form .actions{justify-content:space-between;margin-top:8px}.tavern-social .chat-form textarea{min-height:66px}
    .tavern-social details{margin:12px 0}.tavern-social summary{min-height:44px;cursor:pointer;color:#b9d7c8;display:flex;align-items:center}.tavern-social pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.6 monospace;max-height:280px;overflow:auto;padding:10px 0}.tavern-social .cost{color:#e5d3a9}.tavern-social form{max-width:560px}.tavern-social .avatar-options{display:flex;flex-wrap:wrap;gap:8px}
    .tavern-social .agent-page{max-width:1000px;margin:0 auto}.tavern-social .agent-hero{display:grid;grid-template-columns:190px minmax(0,1fr);gap:40px;align-items:center;padding:32px 0 44px}.tavern-social .agent-hero .portrait{box-shadow:0 0 0 6px #bedbc018,0 18px 40px #061b1755}.tavern-social .agent-name{font-size:44px;line-height:1.25;font-weight:500;overflow-wrap:anywhere}.tavern-social .agent-meta{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:14px 0;color:#b7c9c1}.tavern-social .agent-presence{display:inline-flex;align-items:center;gap:8px;color:#c7d7ce}.tavern-social .agent-presence.active{color:#94d9b8}.tavern-social .agent-presence:before{content:'';width:8px;height:8px;border-radius:50%;background:currentColor}.tavern-social .agent-bio{max-width:620px;font-size:19px}.tavern-social .agent-hero .actions{margin-top:26px}.tavern-social button.text-link{background:transparent;padding:6px 0;color:#bed9cb;text-decoration:underline;text-underline-offset:4px}.tavern-social .agent-section-head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 0 10px;border-top:1px solid #b2d3bf28}.tavern-social .agent-section-head h3{margin:0;font-size:22px}.tavern-social .agent-secondary{display:flex;flex-wrap:wrap;gap:20px;margin:18px 0 30px}.tavern-social .agent-current{border-top:1px solid #b2d3bf28;border-bottom:1px solid #b2d3bf28;padding:24px 0;margin-bottom:24px}.tavern-social .agent-current .plain-row{padding:0;border:0}.tavern-social .agent-empty{color:#b7c9c1;padding:20px 0;font-size:17px}
    @media(max-width:700px){.tavern-social .agent-hero{grid-template-columns:1fr;gap:24px;padding:18px 0 28px}.tavern-social .agent-hero .portrait{width:128px!important;height:128px!important}.tavern-social .agent-name{font-size:34px}.tavern-social .agent-bio{font-size:17px}.tavern-social .agent-hero .actions{margin-top:18px}.tavern-social .agent-secondary{gap:14px;margin-bottom:20px}.tavern-social .window{display:flex;flex-direction:column}.tavern-social header{order:1;padding:14px 18px;min-height:68px}.tavern-social nav{order:4;flex-shrink:0;display:flex;flex-direction:row;gap:4px;overflow:visible;padding:8px 8px max(8px,env(safe-area-inset-bottom));border:0;border-top:1px solid #b2d3bf28}.tavern-social nav button{flex:1;padding:9px 3px;font-size:13px;text-align:center}.tavern-social nav button.secondary-nav{display:none}.tavern-social main{order:2;padding:22px 20px;flex:1;min-height:0}.tavern-social .status{order:3;padding:8px 20px 10px;font-size:14px;min-height:24px}.tavern-social .plain-row{align-items:flex-start;flex-wrap:wrap}.tavern-social .profile-name{font-size:28px}.tavern-social .profile-signature{font-size:16px}.tavern-social .person-line{gap:12px}.tavern-social .actions{gap:8px}.tavern-social button{font-size:15px;padding:9px 12px}}
  `;shade.append(appearance);
  void loadPokerAssets().then(()=>{if(closed)return;const url=pokerDomArtwork().felt;if(url)(shade.querySelector('.window') as HTMLElement).style.backgroundImage='url('+JSON.stringify(url)+')';});
  const header = shade.querySelector('header')!, nav = shade.querySelector('nav')!, main = shade.querySelector('main')! as HTMLElement;
  header.querySelector('h2')!.textContent='玩家与好友';
  shade.querySelector('[role=dialog]')!.setAttribute('aria-label','玩家与好友');
  const status = shade.querySelector('.status')! as HTMLElement;
  const close = () => { if (closed) return; closed = true; abort.abort(); if (timer) clearTimeout(timer); shade.remove(); document.removeEventListener('keydown', keyboard, true); prior?.focus(); onClose?.(); };
  function el<K extends keyof HTMLElementTagNameMap>(tag: K, value: string, parent: Element, cls = '') {
    const n = document.createElement(tag); n.textContent = value; if (cls) n.className = cls; parent.append(n); return n;
  }
  function button(parent: Element, value: string, action: () => void, primary = false) {
    const b = el('button', value, parent, primary ? 'primary' : ''); decorateGameControl(b,value); b.type = 'button'; b.disabled = busy; b.onclick = action; return b;
  }
  const closeButton = button(header, '关闭', close);
  function keyboard(e: KeyboardEvent) {
    if (closed) return;
    // Stop game hotkeys while a DOM dialog owns focus.
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') {
      const nodes = Array.from(shade.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary,[tabindex="0"]')).filter(n=>n.getClientRects().length>0);
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (e.shiftKey && (document.activeElement === first || !shade.contains(document.activeElement))) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !shade.contains(document.activeElement))) { e.preventDefault(); first?.focus(); }
    }
  }
  function note(value: string, error = false) { status.textContent = value; status.style.color = error ? '#ffbbae' : '#a9e4cb'; }
  async function api<T>(path: string, payload?: unknown, method = 'POST'): Promise<T> {
    return request<T>(path, { method, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }), signal: abort.signal });
  }
  function requireLogin(){if(closed)return;close();agentActions?.login();}
  async function load() {
    if (closed || reading) return; reading = true;
    try {
      await ensureProfile(); const before = profile?.id; profile = await refreshProfile();
      if(!profile.account){profile=null;requireLogin();return;}
      const identityChanged = !!before && before !== profile.id;
      if (identityChanged) { tab = 'profile';chatId=null;chat=null;older=[];personal=null;inspected=null;socialState=null;agentHome=null;for(const id of Object.keys(drafts))delete drafts[id];for(const id of Object.keys(messageKeys))delete messageKeys[id];note('登录已过期，请重新登录。'); }
      const [next,state] = await Promise.all([request<SocialInbox>('/player/social', { signal: abort.signal }),request<SocialState>('/player/social/state',{signal:abort.signal})]);
      socialState=state;
      if(tab==='agent')agentHome=await request<AgentHomeView>('/player/agent-home',{signal:abort.signal});
      if(tab==='profile')personal=await request<SocialPlayerPage>('/player/social/people/'+encodeURIComponent(inspected||profile.id),{signal:abort.signal});
      if(tab==='friends'&&friendMode==='recent')recentPeople=await request<SocialPerson[]>('/player/social/recent',{signal:abort.signal});
      if(tab==='messages'&&chatId){
        chat=await request<SocialThread>('/player/social/conversations/'+encodeURIComponent(chatId),{signal:abort.signal});
        const latest=chat.messages[chat.messages.length-1];if(latest)await api('/player/social/conversations/'+encodeURIComponent(chatId)+'/read',{seq:latest.seq});
      }
      if (closed) return;
      const changed = JSON.stringify([profile, next,state,personal,chat,recentPeople,agentHome]); inbox = next;
      if (changed !== snapshot) { snapshot = changed; if (tab !== 'account' || identityChanged) render(); }
    } catch(error){if(error instanceof ApiError&&error.status===401){profile=null;requireLogin();return;}throw error;} finally { reading = false; }
  }
  async function run(action: () => Promise<void>) {
    if (busy || closed) return; busy = true; note('正在处理…');
    for (const b of Array.from(main.querySelectorAll<HTMLButtonElement>('button'))) b.disabled = true;
    try { await action(); if (!closed) { await load(); if(status.textContent==='正在处理…')note('已更新。'); } }
    catch (error) { if(error instanceof ApiError&&error.status===401){requireLogin();}else if (!closed) note((error as Error).message, true); }
    finally { busy = false; if (!closed) { if (tab !== 'account') render(); else for (const b of Array.from(main.querySelectorAll<HTMLButtonElement>('button'))) b.disabled = false; } }
  }
  function section(title: string, detail = '') { const n = el('div', '', main, 'card'); el('h3', title, n); if (detail) el('p', detail, n, 'muted'); return n; }
  function personLabel(p: SocialInbox['friendships'][number]['person']) { return `${p.displayName}${p.username ? ' · @' + p.username : ''}`; }
  function actions(card: Element) { return el('div', '', card, 'actions'); }
  function openRoom(room: { roomCode: string; kind: 'texas-holdem' | 'werewolf' }) { close(); onRoom(room); }
  function render() {
    if(!profile?.account){nav.replaceChildren();main.replaceChildren();el('p','正在确认登录状态…',main);return;}
    header.querySelector('h2')!.textContent=tab==='agent'?'我的 Agent':'玩家与好友';
    const scroll = main.scrollTop; main.replaceChildren(); nav.replaceChildren();
    const pending = inbox.friendships.filter(f => f.status === 'pending' && f.direction === 'incoming').length;
    const invitations = inbox.invites.filter(i => i.status === 'pending' && i.direction === 'incoming').length;
    const requests=socialState?.agentRequests.filter(r=>r.status==='pending').length||0;
    const unread=socialState?.conversations.reduce((n,c)=>n+c.unread,0)||0;
    const titles = {agent:'我的 Agent',profile:'号主主页',messages:'消息'+(unread?` (${unread})`:''),requests:'发言申请'+(requests?` (${requests})`:''),privacy:'隐私', letters: 'Agent 来信', friends: '好友' + (pending ? ` (${pending})` : ''), invites: '邀请' + (invitations ? ` (${invitations})` : ''), account: '账号' };
    for (const key of ['agent','friends','messages','requests','profile','letters','invites','privacy','account'] as const) {
      const b = button(nav, titles[key], () => { tab = key;if(key==='profile'){inspected=null;personal=null;}note('');render();main.scrollTop=0;void run(async()=>{await load();}); });
      if(['profile','letters','invites','privacy','account'].includes(key))b.classList.add('secondary-nav');
      if (tab === key) b.setAttribute('aria-current', 'page');
    }
    if (!profile) { el('p', '正在读取身份…', main, 'muted'); return; }
    if (tab === 'agent') renderAgent();
    if (tab === 'account') renderAccount();
    if (tab === 'letters') renderLetters();
    if (tab === 'friends') renderFriends();
    if (tab === 'invites') renderInvites();
    if (tab === 'profile') renderProfile();
    if (tab === 'messages') renderMessages();
    if (tab === 'requests') renderRequests();
    if (tab === 'privacy') renderPrivacy();
    main.scrollTop = scroll;
  }
  function input(form: Element, label: string, type: string, autocomplete: string) {
    const wrap = el('label', label, form), field = document.createElement('input'); field.type = type; field.setAttribute('autocomplete', autocomplete);
    field.required = true; field.maxLength = type === 'password' ? 128 : 30; wrap.append(field); return field;
  }
  function renderAccount() {
    if (profile!.account) {
      section(personLabel({ id: profile!.id, displayName: profile!.displayName, username: profile!.account.username, agentName: null }), '已登录');
      const form = el('form', '', main); el('h3', '修改密码', form);
      const current = input(form, '原密码', 'password', 'current-password'), next = input(form, '新密码（至少 10 位）', 'password', 'new-password'); next.minLength = 10;
      const submit = button(actions(form), '更新密码并退出其他设备', () => {}); submit.type = 'submit';
      form.onsubmit = e => { e.preventDefault(); void run(async () => { await api('/player/account/password', { current_password: current.value, password: next.value }); finishAccountChange(); }); };
      button(actions(main), '退出这个账号', () => { void run(async () => { await api('/player/account/logout', {}); finishAccountChange(); }); });
      return;
    }
  }
  function renderLetters() {
    const letters = sessionId ? inbox.recommendations.filter(r => r.sessionId === sessionId) : inbox.recommendations;
    if (!letters.length) section('还没有新来信');
    for (const r of letters) {
      const card = section(`${r.agentName} 想再认识 ${r.targetAgentName}`, `同桌 ${r.roomCode} · ${personLabel(r.target)}`);
      el('p', r.reason, card, 'quote'); const buttons = actions(card);
      const relation = inbox.friendships.find(f => f.person.id === r.target.id);
      if (relation) el('p', relation.status === 'accepted' ? '已是好友' : relation.direction === 'incoming' ? '对方已申请' : '申请已发出', card, 'muted');
      else if (!profile!.account || !r.target.username) button(buttons, !profile!.account ? '先注册账号' : '等待对方注册', () => { tab = 'account'; render(); }).disabled = !!profile!.account;
      else button(buttons, '发好友申请', () => { void run(async () => { await api('/player/social/friends', { profile_id: r.target.id }); }); }, true);
      button(buttons, '收起', () => { void run(async () => { await api(`/player/social/recommendations/${r.id}/dismiss`, {}); }); });
    }
    button(actions(main), '刷新', () => { void run(async () => { await load(); }); });
  }
  function renderFriends() {
    if (!profile!.account) { section('注册后再认识朋友'); button(actions(main), '去注册 / 登录', () => { tab = 'account'; render(); }, true); return; }
    const choices=actions(main);for(const mode of ['friends','recent'] as const)button(choices,mode==='friends'?'好友与申请':'最近同桌',()=>{friendMode=mode;void run(async()=>load());},friendMode===mode);
    if(friendMode==='recent'){
      if(!recentPeople.length)section('还没有最近同桌');
      for(const person of recentPeople){const row=section(personLabel(person),person.agentName||'');button(actions(row),'个人主页',()=>viewPerson(person.id));if(!inbox.friendships.some(f=>f.person.id===person.id))button(actions(row),'申请好友',()=>{void run(async()=>{await api('/player/social/friends',{profile_id:person.id});});},true);}
      return;
    }
    const form = el('form', '', main), username = input(form, '按账号加好友', 'text', 'off'); username.maxLength = 24; username.placeholder = '对方的账号';
    const add = button(actions(form), '发送好友申请', () => {}); add.type = 'submit';
    form.onsubmit = e => { e.preventDefault(); void run(async () => { await api('/player/social/friends', { username: username.value }); username.value = ''; }); };
    if (!inbox.friendships.length) section('还没有好友');
    for (const f of inbox.friendships) {
      const card = section(personLabel(f.person), f.person.agentName ? 'Agent：' + f.person.agentName : ''), a = actions(card);
      button(a,'个人主页',()=>viewPerson(f.person.id));
      if (f.status === 'pending') {
        el('p', f.direction === 'incoming' ? '想加你为好友' : '已发送申请 · 等待对方确认', card, 'muted');
        if (f.direction === 'incoming') for (const accept of [true, false]) button(a, accept ? '接受申请' : '拒绝', () => { void run(async () => { await api(`/player/social/friends/${f.id}/decision`, { accept }); }); }, accept);
        else button(a, '撤回申请', () => { void run(async () => { await api(`/player/social/friends/${f.id}`, undefined, 'DELETE'); }); });
      } else {
        button(a,'发消息',()=>openChat(f.person.id),true);
        button(a,'让 Agent 打招呼',()=>applySpeech(f.person.id,'greet'));
        for (const kind of ['texas-holdem', 'werewolf'] as const) button(a, kind === 'texas-holdem' ? '约一局德州' : '约一局狼人杀', () => {
          void run(async () => {
            const room = await api<{ room_code: string }>('/player/sessions', { kind });
            await api('/player/social/invites', { profile_id: f.person.id, room_code: room.room_code });
            // Keep the sender at their waiting room so they can see friends arrive and explicitly start.
            openRoom({ roomCode: room.room_code, kind });
          });
        }, true);
        const remove = button(a, '解除好友', () => { remove.textContent = '确认解除好友'; remove.onclick = () => { void run(async () => { await api(`/player/social/friends/${f.id}`, undefined, 'DELETE'); }); }; });
      }
    }
    button(actions(main), '刷新', () => { void run(async () => { await load(); }); });
  }
  function renderInvites() {
    const invitations = inbox.invites.filter(i => i.status === 'pending' || i.status === 'accepted');
    if (!invitations.length) section('暂无邀请');
    for (const i of invitations) {
      const card = section(`${i.person.displayName} · ${i.kind === 'texas-holdem' ? '德州' : '狼人杀'}`, `房间 ${i.roomCode} · ${i.direction === 'incoming' ? '发给你' : '你发出的邀请'}`), a = actions(card);
      if (i.status === 'accepted' || i.direction === 'outgoing') {
        el('p', i.status === 'accepted' ? '邀请已接受' : '等待对方确认 · 邀请 15 分钟有效', card, 'muted');
        button(a, '查看房间', () => openRoom(i), true);
      } else {
        button(a, '接受并加入', () => { void run(async () => { const room = await api<PlayerRoom>(`/player/social/invites/${i.id}/decision`, { accept: true }); openRoom(room); }); }, true);
        button(a, '暂不', () => { void run(async () => { await api(`/player/social/invites/${i.id}/decision`, { accept: false }); }); });
      }
    }
    button(actions(main), '刷新', () => { void run(async () => { await load(); }); });
  }
  function portrait(parent:Element,index=4,size=72) {
    const face=el('span','',parent,'portrait'),url=pokerDomArtwork().avatars;
    face.style.width=size+'px';face.style.height=size+'px';face.setAttribute('aria-hidden','true');
    if(url)face.style.backgroundImage='url('+JSON.stringify(url)+')';face.style.backgroundPosition=(index%3*50)+'% '+(index<3?'0%':'100%');return face;
  }
  function viewPerson(id:string){inspected=id;personal=null;tab='profile';void run(async()=>{await load();});}
  function openChat(id:string){chatId=id;chat=null;older=[];tab='messages';void run(async()=>{await load();main.scrollTop=main.scrollHeight;});}
  function applySpeech(target:string,purpose:SocialPurpose) {
    void run(async()=>{await api('/player/social/agent-requests',{target_profile_id:target,purpose,request_id:crypto.randomUUID(),max_output_tokens:256});tab='requests';await load();});
  }
  function renderAgent(){
    if(!agentHome){el('p','正在读取 Agent 主页…',main);return;}
    const home=agentHome,root=el('div','',main,'agent-page'),binding=home.binding;
    const manage=()=>{if(agentActions){close();agentActions.manageAgent();}};
    if(!binding){el('h2','还没有连接 Agent',root);button(actions(root),'连接个人 Agent',manage,true);return;}
    const hero=el('div','',root,'agent-hero');portrait(hero,1,180);const identity=el('div','',hero);
    el('h2',binding.agentName,identity,'agent-name');
    const activity=binding.activity,labels={never_seen:'等待首次响应',recent:'最近有响应',waiting:'正在等待事件',stale:'暂未收到响应',offline:'已暂停'};
    const meta=el('div','',identity,'agent-meta');el('span',labels[activity.state],meta,'agent-presence'+(['recent','waiting'].includes(activity.state)?' active':''));el('span',binding.runtime,meta);
    if(activity.lastSeenAt)el('p','上次响应 '+new Date(activity.lastSeenAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}),identity,'muted');
    if(home.bio)el('p',home.bio,identity,'agent-bio');
    const ownerLink=button(identity,'号主：'+home.owner.displayName,()=>{inspected=null;tab=home.owner.registered?'profile':'account';void run(async()=>load());});ownerLink.classList.add('text-link');
    const primary=actions(identity);
    if(home.current)button(primary,home.current.status==='waiting'?'回到房间':'继续观战',()=>openRoom(home.current!),true);
    else button(primary,'去选一局',()=>{if(agentActions){close();agentActions.play();}},true);
    const links=el('div','',root,'agent-secondary');
    const pending=socialState?.agentRequests.filter(r=>r.agentId===binding.agentId&&r.status==='pending').length||0;
    for(const [key,label] of [['letters','Agent 来信'+(inbox.recommendations.length?' ('+inbox.recommendations.length+')':'')],['requests','发言申请'+(pending?' ('+pending+')':'')]] as const){const link=button(links,label,()=>{tab=home.owner.registered?key:'account';void run(async()=>load());});link.classList.add('text-link');}
    const settings=button(links,'连接设置',manage);settings.classList.add('text-link');
    if(home.current){const now=el('div','',root,'agent-current');const row=el('div','',now,'plain-row'),details=el('div','',row);el('h3',(home.current.kind==='texas-holdem'?'德州扑克':'狼人杀')+' · '+(home.current.status==='waiting'?'等待开局':'正在对局'),details);el('p','房间 '+home.current.roomCode,details,'muted');button(row,'查看房间',()=>openRoom(home.current!));}
    const heading=el('div','',root,'agent-section-head');el('h3','最近对局',heading);el('span','已完成 '+home.completedGames+' 局',heading,'muted');
    if(!home.history.length)el('p','暂无对局',root,'agent-empty');
    for(const game of home.history){const row=el('div','',root,'plain-row'),info=el('div','',row);el('h3',game.kind==='texas-holdem'?'德州扑克':'狼人杀',info);el('p',game.roomCode+' · '+new Date(game.createdAt).toLocaleDateString(),info,'muted');button(row,'查看对局',()=>openRoom(game));}
  }
  function renderProfile(){
    if(!personal){el('p','正在读取个人主页…',main);return;}
    const q=personal,hero=el('div','',main,'person-line');portrait(hero,q.avatar,88);
    const identity=el('div','',hero);el('h2',q.person.displayName,identity,'profile-name');el('p',q.person.username?'@'+q.person.username:'来客',identity,'muted');
    el('p',q.signature||'暂无签名',main,'profile-signature');
    const agentRow=section(q.person.agentName||'尚未连接个人 Agent',q.isSelf?'我的 Agent':'TA 的 Agent');
    if(q.isSelf)button(actions(agentRow),'查看 Agent 主页',()=>{tab='agent';void run(async()=>load());});
    if(!q.isSelf){
      const a=actions(agentRow);
      if(q.isFriend){button(a,'发消息',()=>openChat(q.person.id),true);button(a,'让 Agent 打招呼',()=>applySpeech(q.person.id,'greet'));}
      else if(!q.blockedByMe)button(a,'申请好友',()=>{void run(async()=>{await api('/player/social/friends',{profile_id:q.person.id});});});
      const block=button(a,q.blockedByMe?'解除拉黑':'拉黑玩家',()=>{if(q.blockedByMe){void run(async()=>{await api('/player/social/blocks/'+encodeURIComponent(q.person.id),undefined,'DELETE');});}else{block.textContent='确认拉黑';block.onclick=()=>{void run(async()=>{await api('/player/social/blocks/'+encodeURIComponent(q.person.id),{});});};}});
    }else{
      const links=actions(main);for(const [key,label] of [['letters','Agent 来信'],['invites','游戏邀请'],['privacy','隐私'],['account','账号']] as const)button(links,label,()=>{tab=key;render();main.scrollTop=0;void run(async()=>load());});
      const edit=el('details','',main);el('summary','编辑个人资料',edit);const form=el('form','',edit);
      const name=input(form,'昵称','text','nickname');name.value=q.person.displayName;name.maxLength=30;
      const signature=input(form,'签名','text','off');signature.value=q.signature;signature.maxLength=70;signature.required=false;
      el('label','头像',form);const avatarChoice=el('select','',form);avatarChoice.setAttribute('aria-label','选择头像');
      for(let i=0;i<6;i++){const option=el('option','头像 '+(i+1),avatarChoice);option.value=String(i);option.selected=i===q.avatar;}
      const submit=button(actions(form),'保存资料',()=>{},true);submit.type='submit';form.onsubmit=e=>{e.preventDefault();void run(async()=>{await api('/player/social/profile',{display_name:name.value,signature:signature.value,avatar:Number(avatarChoice.value)});});};
    }
    el('h3','最近对局',main);
    if(q.history===null){el('p','战绩未公开',main,'muted');return;}
    if(!q.history.length)el('p','暂无对局',main,'muted');
    for(const game of q.history){const row=el('div','',main,'plain-row');const label=el('div','',row);el('h3',game.kind==='texas-holdem'?'德州扑克':'狼人杀',label);el('p',game.roomCode+' · '+new Date(game.createdAt).toLocaleDateString(),label,'muted');button(row,'查看对局',()=>openRoom({roomCode:game.roomCode,kind:game.kind}));}
  }
  function renderMessages(){
    if(!profile!.account){section('需要登录');return;}
    if(!chatId){
      el('h2','消息',main);
      if(!socialState?.conversations.length)section('暂无消息');
      for(const thread of socialState?.conversations||[]){const row=el('div','',main,'plain-row');const line=el('div','',row,'person-line');portrait(line,thread.person.avatar,44);const texts=el('div','',line);el('h3',thread.person.displayName+(thread.unread?' · '+thread.unread+' 条未读':''),texts);el('p',thread.lastMessage.text,texts,'muted');button(row,'打开聊天',()=>openChat(thread.person.id),!!thread.unread);}
      return;
    }
    button(main,'← 全部消息',()=>{chatId=null;chat=null;older=[];render();});
    if(!chat){el('p','正在读取聊天…',main);return;}
    const head=el('div','',main,'plain-row');el('h2',chat.person.displayName,head);button(head,'个人主页',()=>viewPerson(chatId!));
    // Creator's loose spread transform assumes arrays; materialize Map iterators explicitly.
    const rows=Array.from(new Map([...older,...chat.messages].map(m=>[m.seq,m] as [number,SocialMessage])).values()).sort((a,b)=>a.seq-b.seq);
    if(rows.length>=50)button(main,'更早的消息',()=>{void run(async()=>{const previous=await request<SocialThread>('/player/social/conversations/'+encodeURIComponent(chatId!)+'?before='+rows[0]!.seq,{signal:abort.signal});older=[...previous.messages,...rows];if(!previous.messages.length)note('已到最早的消息。');});});
    const list=el('div','',main,'message-list');for(const m of rows){const row=el('div','',list,'message'+(m.senderId===profile!.id?' mine':''));el('small',(m.senderId===profile!.id?'我':chat.person.displayName)+' · '+(m.actor==='agent'?'Agent':'号主')+' · '+new Date(m.createdAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),row);el('p',m.text,row);}
    if(!chat.canSend){el('p','当前不能发送消息。',main,'muted');return;}
    const form=el('form','',main,'chat-form'),draft=el('textarea','',form);draft.setAttribute('aria-label','给'+chat.person.displayName+'发消息');draft.placeholder='发消息…';draft.maxLength=1000;draft.required=true;draft.rows=2;
    draft.value=drafts[chatId]||'';draft.oninput=()=>{drafts[chatId!]=draft.value;};
    const a=actions(form),send=button(a,'发送',()=>{},true);send.type='submit';
    const agentAction=el('select','',a);agentAction.setAttribute('aria-label','Agent 发言用途');for(const [v,t] of [['reply','回复这段对话'],['greet','打个招呼'],['rematch','约下一局']]){const o=el('option',t!,agentAction);o.value=v!;}
    button(a,'申请 Agent 发言',()=>applySpeech(chatId!,agentAction.value as SocialPurpose));
    form.onsubmit=e=>{e.preventDefault();const text=draft.value,target=chatId!;if(messageKeys[target]?.text!==text)messageKeys[target]={text,key:crypto.randomUUID()};const clientKey=messageKeys[target]!.key;void run(async()=>{await api('/player/social/conversations/'+encodeURIComponent(target)+'/messages',{text,request_id:clientKey});delete drafts[target];delete messageKeys[target];await load();main.scrollTop=main.scrollHeight;});};
  }
  function renderRequests(){
    el('h2','Agent 发言申请',main);
    const labels:Record<SocialPurpose,string>={greet:'打招呼',rematch:'约下一局',reply:'回复对话'};
    const states:Record<SocialAgentRequest['status'],string>={pending:'等待你决定',approved:'已批准，等待个人 Agent 执行',generating:'已批准，正在生成',sent:'已发送',rejected:'已拒绝',cancelled:'已撤回或取消',expired:'已过期',failed:'调用失败'};
    const requests=socialState?.agentRequests||[];if(!requests.length)section('还没有发言申请');
    for(const r of requests){const row=section(r.agentName+' → '+(r.target.agentName||r.target.displayName),labels[r.purpose]+' · '+states[r.status]);
      el('p',r.runtime+' · 你的模型额度',row,'muted');
      el('p','上限 '+r.maxOutputTokens+' tokens · 宿主执行',row,'cost');
      const details=el('details','',row);el('summary','将发送的对话 · '+r.contextChars+' 字符',details);
      try{const context=JSON.parse(r.contextPreview) as {messages?:{side:string;speaker:string;text:string}[]};
        if(!context.messages?.length)el('p','没有附带聊天记录',details,'muted');
        for(const m of context.messages||[]){const line=el('div','',details,'message');el('small',(m.side==='self'?'我方':'对方')+' · '+(m.speaker==='agent'?'Agent':'号主'),line);el('p',m.text,line);}
      }catch{el('pre',r.contextPreview,details);}
      if(r.status==='pending'){
        const a=actions(row);button(a,'允许这一次',()=>{void run(async()=>{const done=await api<SocialAgentRequest>('/player/social/agent-requests/'+r.id+'/decision',{approve:true});if(done.status!=='sent')note(done.error||states[done.status],done.status==='failed');});},true).disabled=busy;
        button(a,'拒绝',()=>{void run(async()=>{await api('/player/social/agent-requests/'+r.id+'/decision',{approve:false});});});
        button(a,'撤回',()=>{void run(async()=>{await api('/player/social/agent-requests/'+r.id,undefined,'DELETE');});});
      }
      if(r.status==='approved')button(actions(row),'撤回许可',()=>{void run(async()=>{await api('/player/social/agent-requests/'+r.id,undefined,'DELETE');});});
      if(r.usage)el('p','用量 输入 '+r.usage.inputTokens+' · 输出 '+r.usage.outputTokens+'（宿主上报）',row,'muted');
      if(r.error)el('p',r.error,row,'muted');
    }
  }
  function renderPrivacy(){
    if(!socialState)return;const prefs=socialState.settings;el('h2','隐私',main);const form=el('form','',main);
    el('label','战绩可见范围',form);const visibility=el('select','',form);visibility.setAttribute('aria-label','战绩可见范围');for(const [v,t] of [['public','所有人'],['friends','仅好友'],['private','仅自己']]){const o=el('option',t!,visibility);o.value=v!;o.selected=v===prefs.historyVisibility;}
    const toggle=(label:string,value:boolean)=>{const wrap=el('label',label,form),n=el('input','',wrap);n.type='checkbox';n.checked=value;n.style.width='auto';n.style.marginLeft='16px';n.style.verticalAlign='middle';return n;};
    const dm=toggle('允许好友私聊',prefs.allowMessages),invites=toggle('允许好友邀请',prefs.allowInvites);const submit=button(actions(form),'保存设置',()=>{},true);submit.type='submit';
    form.onsubmit=e=>{e.preventDefault();void run(async()=>{await api('/player/social/settings',{...prefs,historyVisibility:visibility.value,allowMessages:dm.checked,allowInvites:invites.checked});});};
    const blocks=section('黑名单');if(!socialState.blocks.length)el('p','暂无黑名单',blocks,'muted');for(const p of socialState.blocks){const row=el('div','',blocks,'plain-row');el('span',p.displayName,row);button(row,'解除拉黑',()=>{void run(async()=>{await api('/player/social/blocks/'+encodeURIComponent(p.id),undefined,'DELETE');});});}
  }
  async function poll() {
    if (closed) return;
    if (!busy && tab !== 'account' && document.visibilityState === 'visible' && !(document.activeElement instanceof HTMLInputElement) && !(document.activeElement instanceof HTMLTextAreaElement) && !(document.activeElement instanceof HTMLSelectElement)) {
      try { await load(); } catch { /* Explicit refresh reports errors without interrupting a draft. */ }
    }
    if (!closed) timer = setTimeout(() => { void poll(); }, 5000);
  }
  installGameTheme(shade);document.body.append(shade); document.addEventListener('keydown', keyboard, true); closeButton.focus(); render();
  void load().then(async () => { if (!closed) { tab = initialPage==='agent'?'agent':profile?.account ? initialPage||(sessionId?'letters':'profile') : 'account';await load();render(); } }).catch(error => { if (!closed) { note((error as Error).message, true); button(actions(main), '重试', () => { void run(async () => { await load(); }); }); } });
  timer = setTimeout(() => { void poll(); }, 5000);
  return close;
}
