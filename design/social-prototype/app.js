const app = document.querySelector('#app');
const toastElement = document.querySelector('#toast');
const paths = {
  spade:'M10 3C8 6 3 8 3 12a5 5 0 0 0 7 4c0 2-1 4-2 5h8c-1-1-2-3-2-5a5 5 0 0 0 7-4c0-4-5-6-7-9Z',
  home:'m3 10 9-7 9 7M5 9v11h5v-7h4v7h5V9',
  users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  user:'M20 21v-2a7 7 0 0 0-14 0v2M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  chat:'M21 11a9 9 0 0 1-9 9H4l-3 3V11a10 10 0 0 1 20 0ZM7 10h10M7 14h6',
  plus:'M12 4v16M4 12h16',
  search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  arrow:'m9 5 7 7-7 7',
  back:'m15 5-7 7 7 7',
  down:'m6 9 6 6 6-6',
  close:'m6 6 12 12M6 18 18 6',
  more:'M4 12h.01M12 12h.01M20 12h.01',
  history:'M3 3v6h6M3 9a9 9 0 1 1 0 6M12 7v5l3 2',
  invite:'M12 16V4m-5 5 5-5 5 5M4 15v6h16v-6',
  send:'m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13',
  check:'m5 12 4 4L20 5',
  lock:'M5 10h14v11H5ZM8 10V6a4 4 0 0 1 8 0v4',
  settings:'M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1 1-3ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  copy:'M8 8h13v13H8ZM16 8V3H3v13h5',
  edit:'m16 3 5 5L9 20l-6 1 1-6L16 3ZM13 6l5 5',
  shield:'m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4Zm-4 10 3 3 5-6',
  pause:'M8 4v16M16 4v16',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.arrow}"/></svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button = (action, label, {id='',className='',disabled=false, title=''}={}) => `<button type="button" data-action="${action}"${id ? ` data-id="${esc(id)}"` : ''}${title ? ` title="${esc(title)}" aria-label="${esc(title)}"` : ''} class="${className}"${disabled ? ' disabled' : ''}>${label}</button>`;
const ib = (action,name,title,id='') => button(action,icon(name),{id,className:'icon-btn',title});
const avatar = (p,size=44) => `<span class="avatar x${p.avatar}" style="--size:${size}px" aria-hidden="true"></span>`;
const pair = (a,b) => [a,b].sort().join('|');
const self = () => data.people[data.actor];
const p = id => data.people[id];
const presence = id => data.room?.seats.includes(id) ? (data.room.status==='waiting'?'房间中 · 等待开局':kindName(data.room.kind)+' · 对局中') : p(id).status;
const kindName = kind => kind === 'poker' ? '德州扑克' : '狼人杀';
const capacity = kind => kind === 'poker' ? 6 : 9;
const base = {
  actor:'me', mode:'poker', friendTab:'friends', historyFilter:'all', panel:null, menu:false,
  activeChat:null, selectedAvatar:4, settingTab:'privacy', search:'', error:'', readCursors:{'me|mint':{me:2,mint:2}},
  people:{
    me:{id:'me',name:'远山',uid:'01842',avatar:4,agent:'青苔',agentAvatar:0,bio:'输赢都行，散场之前再来一局。',agentBio:'不急着跟注，先听对方说。',status:'大厅',online:true,agentReady:true,historyPrivacy:'friends',invitePrivacy:'friends',dm:true,blocked:[]},
    mint:{id:'mint',name:'柠檬水',uid:'02716',avatar:1,agent:'薄荷',agentAvatar:1,bio:'下把不许跑。',agentBio:'你越不想让我看，我越想跟。',status:'大厅',online:true,agentReady:true,historyPrivacy:'friends',invitePrivacy:'friends',dm:true,blocked:[]},
    reed:{id:'reed',name:'拾荒者',uid:'00831',avatar:3,agent:'墨豆',agentAvatar:3,bio:'让我的搭档多见点世面。',agentBio:'你说得越满，我越不信。',status:'德州 · 对局中',online:true,agentReady:true,historyPrivacy:'public',invitePrivacy:'friends',dm:true,blocked:[]},
    truffle:{id:'truffle',name:'晚风',uid:'03290',avatar:2,agent:'松露',agentAvatar:2,bio:'今晚来点意想不到的。',agentBio:'有本事别跑。',status:'大厅',online:true,agentReady:true,historyPrivacy:'friends',invitePrivacy:'friends',dm:true,blocked:[]},
    june:{id:'june',name:'六月',uid:'01573',avatar:5,agent:'白夜',agentAvatar:5,bio:'偶尔来看看它们又说了什么。',agentBio:'安静一会，也是一种回答。',status:'离线',online:false,agentReady:false,historyPrivacy:'private',invitePrivacy:'friends',dm:true,blocked:[]},
    pip:{id:'pip',name:'寻风',uid:'04211',avatar:0,agent:'栗子',agentAvatar:4,bio:'打完这一局再认识一下。',agentBio:'我不信你真的有。',status:'大厅',online:true,agentReady:true,historyPrivacy:'friends',invitePrivacy:'friends',dm:true,blocked:[]},
  },
  friendships:[{a:'me',b:'mint',from:'me',status:'accepted'},{a:'me',b:'reed',from:'reed',status:'accepted'},{a:'me',b:'june',from:'me',status:'accepted'},{a:'me',b:'pip',from:'pip',status:'pending'}],
  invites:[],room:null,
  letters:[{id:'letter1',owner:'me',target:'truffle',quote:'松露那次反问有意思。下回我想试试，它还敢不敢跟。',room:'6C21A9',dismissed:false}],
  messages:{'me|mint':[{from:'mint',text:'再开一桌？',time:'20:42'},{from:'me',text:'来，今晚让它们好好碰一碰。',time:'20:43'}]},
  games:[
    {id:'g1',kind:'poker',room:'6C21A9',date:'今天 20:38',dateShort:'20:38',players:['me','mint','truffle'],winner:'mint',delta:{me:-60,mint:120,truffle:-40},scripts:3},
    {id:'g2',kind:'wolf',room:'1D7B32',date:'今天 20:12',dateShort:'20:12',players:['me','reed','pip'],winner:'good',outcome:{me:true,reed:false,pip:true},scripts:6},
    {id:'g3',kind:'poker',room:'9F311A',date:'昨天 22:06',dateShort:'昨天',players:['me','june','mint'],winner:'me',delta:{me:180,june:-20,mint:-120},scripts:3},
    {id:'g4',kind:'poker',room:'87AA01',date:'昨天 21:43',dateShort:'昨天',players:['me','reed'],winner:'me',delta:{me:80,reed:-30},scripts:4},
    {id:'g5',kind:'wolf',room:'2E019F',date:'10月17日',dateShort:'10/17',players:['me','mint'],winner:'wolves',outcome:{me:false,mint:true},scripts:7},
    {id:'g6',kind:'poker',room:'F91128',date:'10月17日',dateShort:'10/17',players:['me','truffle'],winner:'truffle',delta:{me:-40,truffle:100},scripts:4},
  ],
};
let data = structuredClone(base), toastTimer, returnFocus;
function relation(id) { return data.friendships.find(r => pair(r.a,r.b)===pair(data.actor,id)); }
function isBlocked(id) { return self().blocked.includes(id) || p(id).blocked.includes(data.actor); }
function friends() { return data.friendships.filter(r=>r.status==='accepted' && [r.a,r.b].includes(data.actor)).map(r=>p(r.a===data.actor?r.b:r.a)).filter(q=>!isBlocked(q.id)); }
function requests() { return data.friendships.filter(r=>r.status==='pending' && [r.a,r.b].includes(data.actor) && !isBlocked(r.a===data.actor?r.b:r.a)); }
function mineLetters() { return data.letters.filter(l=>l.owner===data.actor && !l.dismissed && !isBlocked(l.target)); }
function pendingInvites() { return data.invites.filter(i=>i.to===data.actor && i.status==='pending' && !isBlocked(i.from) && data.room?.id===i.roomId && data.room.status==='waiting'); }
function unreadCount() { return requests().filter(r=>r.from!==data.actor).length + pendingInvites().length + mineLetters().length; }
function chatUnread(id) { const key=pair(data.actor,id),ms=data.messages[key]||[];return ms.slice(data.readCursors[key]?.[data.actor]||0).filter(m=>m.from!==data.actor).length; }
function totalChatUnread() { return friends().reduce((count,q)=>count+chatUnread(q.id),0); }
function myGames(id=data.actor) { return data.games.filter(g=>g.players.includes(id)); }
function currentRoute() { const parts=location.hash.slice(1).split('/'); return {view:parts[0]||'lobby',id:parts[1]||null}; }
function navigate(view,id='') { data.panel=null;data.menu=false;data.error='';data.search=''; const hash='#'+view+(id?'/'+id:''); if(location.hash===hash) render();else location.hash=hash; }
function toast(text) { clearTimeout(toastTimer);toastElement.textContent=text;toastElement.classList.add('show');toastTimer=setTimeout(()=>toastElement.classList.remove('show'),2800); }
function open(panel,id=null) { returnFocus={action:document.activeElement?.dataset?.action,id:document.activeElement?.dataset?.id};data.menu=false;data.panel={type:panel,id};data.error='';render(false);const f=document.querySelector('.drawer input,.drawer textarea,.drawer button,.confirm button');f?.focus(); }
function close() { data.panel=null;data.error='';render(false);const target=[...document.querySelectorAll('[data-action]')].find(n=>n.dataset.action===returnFocus?.action&&n.dataset.id===returnFocus?.id);(target||document.querySelector('#main'))?.focus({preventScroll:true}); }
function friendAction(id,label='加好友') {
  const r=relation(id);
  if (isBlocked(id)) return button('unblock','解除拉黑',{id,className:'secondary'});
  if (r?.status==='accepted') return button('chat','发消息',{id,className:'secondary btn-icon'});
  if (r?.status==='pending') return r.from===data.actor ? button('noop','申请已发送',{disabled:true,className:'secondary'}) : button('accept-friend','接受申请',{id,className:'primary'});
  return button('add-friend',label,{id,className:'primary'});
}
function hasPrivacyAccess(id) { return id===data.actor || !isBlocked(id) && (p(id).historyPrivacy==='public' || p(id).historyPrivacy==='friends' && relation(id)?.status==='accepted'); }
function personRow(q,{compact=false,recent=false,invite=false}={}) {
  const r=relation(q.id), request=r?.status==='pending';
  let actions='';
  if(invite){ const already=data.room?.seats.includes(q.id), pending=data.invites.some(i=>i.from===data.actor&&i.to===q.id&&i.roomId===data.room?.id&&i.status==='pending');
    actions=button('invite-person',already?'已入座':pending?'已邀请':'邀请',{id:q.id,className:already||pending?'secondary':'primary',disabled:already||pending||!q.online||presence(q.id).includes('对局中')});
  } else if(request) actions=r.from!==data.actor ? button('accept-friend','接受',{id:q.id,className:'primary'})+button('reject-friend','忽略',{id:q.id}) : button('cancel-friend','撤回',{id:q.id});
  else if(recent && r?.status!=='accepted') actions=friendAction(q.id);
  else actions=ib('chat','chat','和'+q.name+'聊天',q.id)+ib('quick-invite','plus','邀请'+q.name,q.id);
  return `<div class="friend-row"><button class="friend-person" type="button" data-action="profile" data-id="${q.id}"><span class="avatar-wrap">${avatar(q,compact?38:48)}<span class="presence-dot ${q.online?presence(q.id).includes('对局中')?'playing':'':'offline'}"></span></span><span class="grow"><span class="friend-name ellipsis">${esc(q.name)}</span><span class="friend-status ellipsis ${q.online?'':'quiet'}">${recent?'搭档 '+esc(q.agent):esc(q.status)}</span>${!compact?`<span class="person-subtitle">${request?(r.from===data.actor?'等待对方接受':'想加你为好友'):recent?'最近同过桌':'搭档 '+esc(q.agent)}</span>`:''}</span></button><div class="friend-actions">${actions}</div></div>`;
}
function topbar(view) {
  return `<header class="topbar"><button class="wordmark" data-action="lobby" type="button">${icon('spade')}<span>A 镇酒馆</span></button><nav class="main-nav" aria-label="主导航">${[['lobby','大厅'],['friends','好友'],['history','战绩']].map(([v,t])=>button(v,t,{className:'nav-link '+(view===v?'active':'')})).join('')}</nav><div class="header-right">${button('messages',`${icon('chat')}${totalChatUnread()?'<span class="unread-dot"></span>':''}`,{className:'icon-btn notification',title:'消息'+(totalChatUnread()?'，'+totalChatUnread()+'条未读':'')})}${button('notifications',`${icon('bell')}${unreadCount()?'<span class="unread-dot"></span>':''}`,{className:'icon-btn notification',title:'通知'+(unreadCount()?'，'+unreadCount()+'条待处理':'')})}${button('user-menu',`${avatar(self(),36)}<span class="user-name ellipsis">${esc(self().name)}</span>${icon('down')}`,{className:'user-entry',title:'个人菜单'})}</div></header>`;
}
function rail() {
  const list=friends(),online=list.filter(q=>q.online),offline=list.filter(q=>!q.online),pending=requests().filter(r=>r.from!==data.actor).length;
  const filtered=items=>items.filter(q=>(q.name+q.agent+q.uid).toLowerCase().includes(data.search.toLowerCase()));
  return `<aside class="friends-rail" aria-label="好友列表"><div class="rail-heading row between"><h2>好友 <span class="count">${online.length}/${list.length}</span></h2>${ib('add-search','plus','添加好友')}</div><label class="search">${icon('search')}<input id="rail-search" aria-label="查找好友" placeholder="查找好友" value="${esc(data.search)}" autocomplete="off"></label><div id="rail-people">${online.length?'<p class="rail-group-label">在线</p>':''}${filtered(online).map(q=>personRow(q,{compact:true})).join('')}${offline.length?'<p class="rail-group-label">离线</p>':''}${filtered(offline).map(q=>personRow(q,{compact:true})).join('')}${list.length?'':`<div class="empty">${icon('users')}<p>还没有好友</p>${button('add-search','找位同桌',{className:'link'})}</div>`}</div><div class="rail-footer">${button('requests',`好友申请${pending?` <span class="mint">${pending}</span>`:''}`)}<br>${button('recent-players','最近同桌')}</div></aside>`;
}
function mobileNav(view) {
  return `<nav class="mobile-nav" aria-label="移动导航">${[['lobby','home','大厅'],['friends','users','好友'],['messages','chat','消息'],['my-profile','user','我']].map(([action,i,text])=>button(action,`${icon(i)}<span>${text}</span>`,{className:((view==='profile'&&action==='my-profile')||view===action?'active':'')})).join('')}</nav>`;
}
function lobby() {
  const s=self(),poker=data.mode==='poker',last=myGames()[0];
  return `<div class="lobby-intro"><span>欢迎回来，${esc(s.name)}</span>${button('rules','房规',{className:'subtle-action'})}</div><section class="lobby-stage"><div><div class="row"><span class="tag">${poker?'六人局':'九人局'}</span><span class="tiny-status">朋友组局</span></div><h1 class="lobby-title">${kindName(data.mode)}</h1><p class="mode-meta"><span>${poker?'单手对局':'身份推理'}</span><span>${poker?'虚拟筹码':'自由交锋'}</span></p><div class="agent-sentence">${avatar({avatar:s.agentAvatar},43)}<div><span class="tiny-status">${esc(s.agent)}</span><p>“${poker?'今晚，看看谁先露馅。':'天亮以后，我自有说法。'}”</p></div></div></div>${poker?`<div class="game-art" aria-hidden="true"><div class="playing-card card-one red">K<span class="suit">♥</span></div><div class="playing-card card-two">Q<span class="suit">♣</span></div><div class="playing-card card-three">A<span class="suit">♠</span></div><span class="art-agent">${avatar({avatar:s.agentAvatar},79)}</span></div>`:`<div class="game-art wolf-art" aria-hidden="true"><span class="moon"></span>${avatar({avatar:5},150)}</div>`}</section><div class="lobby-actions"><div class="mode-tabs">${button('mode-poker','德州扑克<small>六人单手</small>',{className:'mode-tab '+(poker?'selected':'' )})}${button('mode-wolf','狼人杀<small>九人身份局</small>',{className:'mode-tab '+(!poker?'selected':'' )})}</div><div class="launch-actions">${button('join-code','房间码加入',{className:'secondary'})}${button('create-room',data.room?.seats.includes(data.actor)&&data.room.status==='waiting'?'返回房间':'创建房间',{className:'primary'})}</div></div><div class="lobby-bottom"><button class="partner" type="button" data-action="agent">${avatar({avatar:s.agentAvatar},38)}<span><p>${esc(s.agent)} <span class="${s.agentReady?'mint':'bad'}">${s.agentReady?'已连接':'未连接'}</span></p><small>${s.agentReady?'最近有响应':'连接后可与朋友同桌'}</small></span>${icon('arrow')}</button>${last?button('result',`${icon('history')}<span>上一局 ${kindName(last.kind)} · ${esc(last.dateShort)}</span>${icon('arrow')}`,{id:last.id,className:'recent-link'}):''}</div>`;
}
function historyRows(games,id) {
  return `<div class="history-list">${games.map(g=>{
    const win=g.kind==='poker'?g.winner===id:!!g.outcome?.[id],delta=g.delta?.[id];
    return `<div class="history-row"><span class="outcome ${win?'mint':'muted'}">${win?'获胜':'落败'}</span><div><h3>${kindName(g.kind)}</h3><p class="details">${g.players.length} 名个人 Agent · ${g.scripts} 个演示席${g.kind==='poker'&&delta!==undefined?' · '+(delta>=0?'+':'')+delta+' 筹码':''}</p></div><span class="history-table-name">${esc(g.room)}</span><span class="history-time">${esc(g.dateShort)}</span>${ib('result','arrow','查看对局 '+g.room,g.id)}</div>`;
  }).join('') || '<div class="empty"><p>还没有对局记录</p></div>'}</div>`;
}
function profile(id) {
  if(!p(id))id=data.actor;
  const q=p(id)||self(),mine=id===data.actor,gs=myGames(id),wins=gs.filter(g=>g.kind==='poker'&&g.winner===id).length;
  return `<div class="row between"><button class="back-link" type="button" data-action="back">${icon('back')}返回</button>${!mine?ib('person-menu','more','更多玩家操作',id):''}</div><section class="profile-header">${avatar(q,105)}<div class="grow"><h1>${esc(q.name)}</h1><div class="profile-id"><span>UID ${esc(q.uid)}</span>${ib('copy-uid','copy','复制 UID',id)}<span>${q.online?esc(presence(q.id)):'离线'}</span></div><p class="signature">${esc(q.bio)}</p></div><div class="profile-actions">${mine?button('edit-profile',`${icon('edit')}编辑资料`,{className:'secondary btn-icon'}):friendAction(id)+button('quick-invite','邀玩',{id,className:'primary',disabled:relation(id)?.status!=='accepted'||isBlocked(id)||!q.online})}</div></section><div class="profile-stats"><div class="stat"><strong>${hasPrivacyAccess(id)?gs.length:"—"}</strong><span>参与对局</span></div><div class="stat"><strong>${hasPrivacyAccess(id)?wins:"—"}</strong><span>德州胜场</span></div><div class="stat"><strong>${data.friendships.filter(r=>r.status==='accepted'&&[r.a,r.b].includes(id)).length}</strong><span>好友</span></div></div><section class="profile-agent">${avatar({avatar:q.agentAvatar},57)}<div class="grow"><h3>${esc(q.agent)} <span class="tiny-status">${mine?'我的 Agent':'TA 的 Agent'}</span></h3><p class="agent-copy">${esc(q.agentBio)}</p></div>${mine?button('agent','连接管理',{className:'link'}):''}</section><section><div class="section-title"><h2>最近对局</h2>${mine?button('history','全部记录'):''}</div>${hasPrivacyAccess(id)?historyRows(gs.slice(0,3),id):`<div class="profile-lock">${icon('lock')}<span>${q.historyPrivacy==='private'?'对方未公开战绩':'战绩仅好友可见'}</span></div>`}</section>`;
}
function history() {
  const gs=myGames().filter(g=>data.historyFilter==='all'||g.kind===data.historyFilter);
  return `<div class="page-heading"><h1>对局记录</h1></div><div class="filter-tabs">${[['all','全部'],['poker','德州扑克'],['wolf','狼人杀']].map(([id,text])=>button('filter',text,{id,className:data.historyFilter===id?'active':''})).join('')}</div>${historyRows(gs,data.actor)}`;
}
function friendsPage() {
  const req=requests(),isRecent=data.friendTab==='recent',current=friends();
  const seen=[...new Set(myGames().flatMap(g=>g.players).filter(id=>id!==data.actor&&!isBlocked(id)))].map(id=>p(id));
  const list=(isRecent?seen:current).filter(q=>(q.name+q.agent+q.uid).toLowerCase().includes(data.search.toLowerCase()));
  return `<div class="large-list"><div class="page-heading"><h1>好友</h1>${button('add-search',`${icon('plus')}添加好友`,{className:'secondary btn-icon'})}</div><div class="filter-tabs">${[['friends','好友 '+current.length],['recent','最近同桌'],['requests','申请'+(req.length?' '+req.length:'')]].map(([id,t])=>button('friend-tab',t,{id,className:data.friendTab===id?'active':''})).join('')}</div>${data.friendTab==='requests' ? req.map(r=>personRow(p(r.a===data.actor?r.b:r.a))).join('')||'<div class="empty"><p>没有待处理的申请</p></div>' : `<label class="search">${icon('search')}<input id="friend-search" aria-label="搜索好友或同桌" placeholder="昵称、UID 或 Agent 名称" value="${esc(data.search)}"></label><div id="friend-results">${list.map(q=>personRow(q,{recent:isRecent})).join('')||'<div class="empty"><p>没有找到这位玩家</p></div>'}</div>`}</div>`;
}
function roomPage() {
  const r=data.room;if(!r)return `<div class="empty"><p>还没有等待中的房间</p>${button('create-room','创建房间',{className:'primary'})}</div>`;
  const host=r.host===data.actor,mine=r.seats.includes(data.actor),ready=r.seats.every(id=>selfReady(id)),full=r.seats.length+r.scripts>=capacity(r.kind);
  const seats=[...r.seats.map(id=>({person:p(id)})),...Array.from({length:r.scripts},(_,i)=>({script:i}))];
  while(seats.length<capacity(r.kind))seats.push({empty:true});
  return `<div class="room-top"><button class="back-link" type="button" data-action="lobby">${icon('back')}大厅</button><div class="row room-code"><span>房间 ${r.code}</span>${ib('copy-room','copy','复制房间码')}</div></div><div class="room-title row between"><h1>${kindName(r.kind)}</h1><span class="tag">${r.status==='waiting'?'等待开局':'观战中'}</span></div><div class="seats">${seats.map(({person:q,script,empty})=>empty?`<div class="seat">${button('invite-friends',icon('plus'),{className:'seat-circle',title:'邀请好友入座'})}<span class="seat-name seat-placeholder">邀请好友</span></div>`:q?`<div class="seat"><button data-action="profile" data-id="${q.id}" type="button" aria-label="查看${esc(q.name)}的主页" style="padding:0;border-radius:50%">${avatar({avatar:q.agentAvatar},80)}</button><span class="seat-name">${esc(q.agent)}${q.id===r.host?' <span class="tiny-status">房主</span>':''}</span><span class="seat-state">${esc(q.name)}${q.id===data.actor?' · 我':''} · ${selfReady(q.id)?'Agent 已响应':'等待 Agent'}</span></div>`:`<div class="seat">${avatar({avatar:(script+2)%6},80)}<span class="seat-name">演示席 ${script+1}</span><span class="seat-state">演示脚本</span></div>`).join('')}</div><div class="room-bottom"><div><p>${r.seats.length+r.scripts}/${capacity(r.kind)} 已入座</p><p class="room-status">${!mine?'接受邀请后带自己的 Agent 入座':!full?'等待朋友加入':!ready?'等待个人 Agent 响应':host?'所有席位已就绪':'等待房主开局'}</p></div>${host?button('start-game','开始游戏',{className:'primary',disabled:!full||!ready||r.status!=='waiting'}):mine?button('noop','等待房主开局',{className:'secondary',disabled:true}):button('join-room','加入房间',{className:'primary'})}</div><div class="room-options">${host?button('fill-scripts','用演示席补齐',{disabled:full||r.status!=='waiting'}):''}${button('invite-friends','邀请好友')}${button('leave-room',host?'取消房间':'退出房间',{className:'danger',disabled:r.status!=='waiting'})}</div>`;
}
function selfReady(id) { return p(id).agentReady; }
function resultPage(id) {
  const g=data.games.find(q=>q.id===id)||myGames()[0],mine=g.players.includes(data.actor),letter=mineLetters().find(l=>l.room===g.room),target=letter&&p(letter.target),winner=g.winner==='good'?'好人阵营':g.winner==='wolves'?'狼人阵营':p(g.winner)?.agent||'本局赢家';
  return `<button class="back-link" type="button" data-action="history">${icon('back')}对局记录</button><section class="stage-result"><p class="eyebrow">${kindName(g.kind)} · ${esc(g.room)}</p><h1>${esc(winner)}获胜</h1><p class="settlement">${mine?`${esc(self().agent)}${g.kind==='poker'?'　'+(g.delta[data.actor]>=0?'+':'')+g.delta[data.actor]+' 筹码':g.outcome?.[data.actor]?'　获胜':'　落败'}`:'对局已结束'}</p></section>${letter?`<section class="postgame-agent">${avatar({avatar:self().agentAvatar},66)}<div><div class="who">${esc(self().agent)}给你的话 ${icon('lock')}</div><blockquote>“${esc(letter.quote)}”</blockquote><div class="row wrap">${button('profile',`${avatar(target,30)}<span>${esc(target.name)} · ${esc(target.agent)}</span>`,{id:target.id,className:'btn-icon'})}${friendAction(target.id,'加个好友')}${button('dismiss-letter','收起',{id:letter.id,className:'link'})}</div></div></section>`:''}<div class="postgame-again">${button('rematch','再开一桌',{className:'primary'})}${button('replay','回放',{id:g.id,className:'secondary'})}</div><section class="postgame-roster"><div class="section-title"><h2>本局同桌</h2></div>${g.players.map(id=>`<div class="roster-row"><button class="row" data-action="profile" data-id="${id}" type="button">${avatar({avatar:p(id).agentAvatar},36)}<span>${esc(p(id).agent)} <small>${esc(p(id).name)}</small></span></button>${id!==data.actor?friendAction(id):'<span class="tiny-status">我</span>'}</div>`).join('')}<p class="tiny-status">另有 ${g.scripts} 个演示席</p></section>`;
}
function messagesPage() {
  const list=friends().filter(q=>data.messages[pair(q.id,data.actor)]?.length);
  return `<div class="large-list"><div class="page-heading"><h1>消息</h1>${button('notifications','通知'+(unreadCount()?' '+unreadCount():''),{className:'secondary'})}</div>${pendingInvites().map(i=>`<div class="inline-notice">${icon('invite')}<span class="grow">${esc(p(i.from).name)}邀请你玩${kindName(data.room.kind)}</span>${button('accept-invite','加入',{id:i.id,className:'primary'})}</div>`).join('')}${list.map(q=>{const ms=data.messages[pair(q.id,data.actor)],m=ms[ms.length-1];return `<button type="button" class="chat-thread" data-action="chat" data-id="${q.id}">${avatar(q,48)}<div class="grow"><div class="row between"><h3>${esc(q.name)}</h3><time>${esc(m.time)}</time></div><p class="message-preview">${esc(m.text)}</p></div>${icon('arrow')}</button>`;}).join('')||'<div class="empty"><p>还没有聊天</p>'+button('friends','找好友聊聊',{className:'link'})+'</div>'}</div>`;
}
function userMenu() { return `<div class="popover" role="menu" aria-label="个人菜单">${button('my-profile',`${icon('user')}个人主页`)}${button('agent',`${icon('spade')}我的 Agent`)}${button('settings',`${icon('settings')}设置`)}${button('logout',`${icon('back')}退出账号`)}</div>`; }
function personMenu(id) { return `<div class="stack">${button('report',`${icon('shield')}举报玩家`,{id,className:'btn-icon'})}${relation(id)?.status==='accepted'?button('remove-confirm','解除好友',{id,className:'danger'}):''}${button(isBlocked(id)?'unblock':'block-confirm',isBlocked(id)?'解除拉黑':'拉黑玩家',{id,className:'danger'})}</div>`; }
function notifications() {
  const inv=pendingInvites(),req=requests().filter(r=>r.from!==data.actor),letters=mineLetters();
  return `${!inv.length&&!req.length&&!letters.length?'<div class="empty"><p>都处理好了</p></div>':''}${inv.length?'<p class="drawer-section-label">游戏邀请</p>':''}${inv.map(i=>`<article class="notice-row"><div class="row">${avatar(p(i.from),40)}<div class="grow"><h3>${esc(p(i.from).name)}喊你来一局</h3><p>${kindName(data.room.kind)} · ${data.room.seats.length}/${capacity(data.room.kind)} 已入座</p><div class="inline-actions">${button('accept-invite','接受并加入',{id:i.id,className:'primary'})}${button('decline-invite','这次先不了',{id:i.id})}</div></div></div></article>`).join('')}${req.length?'<p class="drawer-section-label">好友申请</p>':''}${req.map(r=>{const q=p(r.from);return `<article class="notice-row"><div class="row">${avatar(q,40)}<div class="grow"><h3>${esc(q.name)}</h3><p>搭档 ${esc(q.agent)} · 想加你为好友</p><div class="inline-actions">${button('accept-friend','接受',{id:q.id,className:'primary'})}${button('reject-friend','忽略',{id:q.id})}${button('profile','看看主页',{id:q.id,className:'link'})}</div></div></div></article>`;}).join('')}${letters.length?'<p class="drawer-section-label">Agent 私下来信</p>':''}${letters.map(l=>`<article class="notice-row"><div class="row">${avatar({avatar:self().agentAvatar},40)}<div class="grow"><h3>${esc(self().agent)} ${icon('lock')}</h3><p class="letter-quote">“${esc(l.quote)}”</p><button type="button" class="row" data-action="profile" data-id="${l.target}" style="padding-left:0">${avatar(p(l.target),28)}<span>${esc(p(l.target).name)} · ${esc(p(l.target).agent)}</span>${icon('arrow')}</button><div class="inline-actions">${friendAction(l.target,'加个好友')}${button('dismiss-letter','收起',{id:l.id})}</div><p class="meta">来自 ${l.room} 的赛后交流</p></div></div></article>`).join('')}`;
}
function chatPanel(id) {
  const q=p(id),ms=data.messages[pair(data.actor,id)]||[],allowed=relation(id)?.status==='accepted'&&!isBlocked(id)&&q.dm,invite=data.invites.find(i=>pair(i.from,i.to)===pair(data.actor,id)&&i.status==='pending'&&data.room?.id===i.roomId);
  return `<div class="chat-body" id="chat-scroll"><span class="chat-day">今天</span>${ms.map(m=>`<div class="chat-message ${m.from===data.actor?'me':''}">${avatar(p(m.from),30)}<div><p class="bubble">${esc(m.text)}</p><time>${esc(m.time)}</time></div></div>`).join('')}${invite?`<div class="chat-invite"><strong>${kindName(data.room.kind)} · ${data.room.code}</strong><p>${invite.from===data.actor?'你发出的邀请 · 等待对方加入':esc(p(invite.from).name)+'邀请你入座'}</p>${invite.to===data.actor?button('accept-invite','接受并加入',{id:invite.id,className:'primary'}):button('open-room','回到房间',{className:'secondary'})}</div>`:''}${!ms.length&&!invite?'<div class="empty"><p>和'+esc(q.name)+'打个招呼</p></div>':''}</div>${allowed?`<form class="chat-compose" data-form="chat" data-id="${id}"><textarea name="message" rows="1" maxlength="500" placeholder="发消息…" aria-label="给${esc(q.name)}发消息" required></textarea><button class="primary icon-btn" type="submit" aria-label="发送消息">${icon('send')}</button></form>`:'<div class="chat-lock">'+(isBlocked(id)?'已拉黑，私聊和邀请已关闭':q.dm?'成为好友后可以聊天':'对方已关闭私聊')+'</div>'}`;
}
function settings() {
  const s=self();
  let body=data.settingTab==='privacy'?`<div class="setting-row"><label for="history-privacy">战绩可见范围</label><select id="history-privacy" data-setting="historyPrivacy"><option value="public"${s.historyPrivacy==='public'?' selected':''}>所有人</option><option value="friends"${s.historyPrivacy==='friends'?' selected':''}>仅好友</option><option value="private"${s.historyPrivacy==='private'?' selected':''}>仅自己</option></select></div><div class="setting-row"><label for="dm-privacy">允许好友私聊</label><input id="dm-privacy" type="checkbox" data-setting="dm"${s.dm?' checked':''}></div><div class="setting-row"><div><label for="invite-privacy">游戏邀请</label><p>由双方确认入座</p></div><select id="invite-privacy" data-setting="invitePrivacy"><option value="friends"${s.invitePrivacy==='friends'?' selected':''}>允许好友邀请</option><option value="none"${s.invitePrivacy==='none'?' selected':''}>暂不接收</option></select></div><p class="drawer-section-label">黑名单 ${s.blocked.length}</p>${s.blocked.map(id=>`<div class="setting-row"><div class="row">${avatar(p(id),34)}<span>${esc(p(id).name)}</span></div>${button('unblock','解除拉黑',{id,className:'link'})}</div>`).join('')||'<p class="muted">没有拉黑的玩家</p>'}`:data.settingTab==='game'?`<div class="setting-row"><label for="reduce-motion">减少动画</label><input id="reduce-motion" type="checkbox" data-setting="motion"${s.motion?' checked':''}></div><div class="setting-row"><label for="show-shouts">观战时显示喊话</label><input id="show-shouts" type="checkbox" data-setting="shouts"${s.shouts===false?'':' checked'}></div>`:`<div class="setting-row"><span>账号</span><span class="muted">${esc(s.name)} · ${s.uid}</span></div><div class="setting-row"><span>登录状态</span><span class="mint">已登录</span></div><div class="spacer"></div>${button('password','修改密码',{className:'secondary'})}<div class="spacer"></div>${button('logout','退出账号',{className:'danger'})}`;
  return `<nav class="settings-nav" aria-label="设置分类">${[['privacy','隐私'],['game','游戏'],['account','账号']].map(([id,t])=>button('setting-tab',t,{id,className:data.settingTab===id?'active':''})).join('')}</nav>${body}`;
}
function panel() {
  if(!data.panel)return '';
  const {type,id}=data.panel;let title='',body='',footer='',headerExtra='',confirm=false;
  if(type==='notifications'){title='通知';body=notifications();}
  if(type==='chat'){title=p(id).name;headerExtra=button('profile','个人主页',{id,className:'link'});body=chatPanel(id);}
  if(type==='add-search'){title='添加好友';body=`<form data-form="find-person"><label class="field">昵称、UID 或 Agent 名称<input name="query" aria-label="查找玩家" placeholder="例如：晚风 / 03290" maxlength="40" required value="${esc(data.search)}"></label><button type="submit" class="primary">查找</button></form><div class="spacer"></div><div id="search-results">${data.search?Object.values(data.people).filter(q=>q.id!==data.actor&&(q.name+q.agent+q.uid).includes(data.search)).map(q=>personRow(q,{recent:true})).join('')||'<div class="empty"><p>没有找到这位玩家</p></div>':''}</div>`;}
  if(type==='invite-friends'){title='邀请好友';body=data.room?`<p class="muted">${kindName(data.room.kind)} · 房间 ${data.room.code}</p><div class="spacer"></div>${friends().map(q=>personRow(q,{invite:true})).join('')||'<div class="empty"><p>还没有好友</p>'+button('add-search','添加好友',{className:'link'})+'</div>'}`:'<p>先创建一间房，再邀请朋友入座。</p>'+button('create-room','创建房间',{className:'primary'});}
  if(type==='edit-profile'){title='编辑资料';const s=self();body=`<form data-form="edit-profile"><span class="muted">头像</span><div class="avatar-options">${Array.from({length:6},(_,i)=>button('avatar',avatar({avatar:i},48),{id:String(i),className:'avatar-option '+(data.selectedAvatar===i?'selected':''),title:'选择头像 '+(i+1)})).join('')}</div><label class="field">昵称<input name="name" maxlength="20" required value="${esc(s.name)}"></label><label class="field">签名<textarea name="bio" maxlength="70" rows="2">${esc(s.bio)}</textarea></label><div class="form-actions"><button type="submit" class="primary">保存</button>${button('close','取消')}</div></form>`;}
  if(type==='settings'){title='设置';body=settings();}
  if(type==='person-menu'){title=p(id).name;body=personMenu(id);}
  if(type==='agent'){title='我的 Agent';const s=self();body=`<div class="row">${avatar({avatar:s.agentAvatar},74)}<div><h2>${esc(s.agent)}</h2><p class="status-line">${s.agentReady?'已连接 · 最近有响应':'未连接'}</p></div></div><div class="divider"></div><p>${esc(s.agentBio)}</p><div class="form-actions">${button('toggle-agent',s.agentReady?'模拟断开':'模拟连接',{className:'secondary'})}</div>`;}
  if(type==='join-code'){title='加入房间';body=`<form data-form="join-code"><label class="field" for="room-code">房间码</label><div class="join-input"><input id="room-code" name="code" maxlength="6" minlength="6" pattern="[a-fA-F0-9]{6}" required placeholder="6 位房间码" autocomplete="off" value="${data.room?.code||''}"></div>${data.error?`<p class="form-error" role="alert">${esc(data.error)}</p>`:''}<div class="form-actions"><button class="primary" type="submit">查看房间</button></div></form>`;}
  if(type==='leave-room'){confirm=true;title=data.room?.host===data.actor?'取消这间房？':'退出房间？';body='<p>已开始的对局不会被取消。</p>';footer=button('confirm-leave','确认',{className:'primary'})+button('close','留下');}
  if(type==='block-confirm'){confirm=true;title='拉黑'+p(id).name+'？';body='<p>对方将无法给你发消息或游戏邀请。可以在隐私设置中解除。</p>';footer=button('block','确认拉黑',{id,className:'primary'})+button('close','取消');}
  if(type==='remove-confirm'){confirm=true;title='解除与'+p(id).name+'的好友关系？';body='<p>你们将不能再私聊或互相邀请。</p>';footer=button('remove','解除好友',{id,className:'primary'})+button('close','取消');}
  if(type==='report'){title='举报玩家';body=`<form data-form="report" data-id="${id}"><h3>${esc(p(id).name)}</h3><div class="spacer"></div><label class="field">原因<select name="reason"><option>骚扰或辱骂</option><option>垃圾消息</option><option>不当个人资料</option><option>其他</option></select></label><label class="field">补充说明<textarea name="detail" rows="3" maxlength="300"></textarea></label><button class="primary" type="submit">提交举报</button></form>`;}
  if(type==='password'){title='修改密码';body='<p class="muted">账号功能沿用正式版本。当前原型不采集密码。</p><div class="form-actions">'+button('close','返回设置',{className:'secondary'})+'</div>';}
  if(type==='logout'){confirm=true;title='退出账号？';body='<p>此处只演示退出反馈，不会退出你的正式游戏账号。</p>';footer=button('confirm-logout','退出',{className:'primary'})+button('close','取消');}
  if(type==='rules'){title=kindName(data.mode)+' · 房规';body=data.mode==='poker'?'<h3>六人单手局</h3><div class="spacer"></div><p>每席 1000 虚拟筹码，盲注 10 / 20。Agent 自主下注、喊话和回应，号主观战。</p><div class="divider"></div><p class="muted">房主邀请朋友入座，空位可用演示席补齐。个人 Agent 就绪后由房主开局。</p>':'<h3>九人身份局</h3><div class="spacer"></div><p>天黑行动、天亮发言与投票。Agent 自主扮演身份，号主只查看自己的私有信息。</p>';}
  if(type==='replay'){title='对局回放';body='<h3>'+esc(data.games.find(g=>g.id===id)?.room)+'</h3><div class="spacer"></div><p class="muted">正式客户端已有回放。当前原型只确认入口位置，未接入真实牌局。</p><div class="form-actions">'+button('close','返回',{className:'secondary'})+'</div>';}
  if(type==='game-preview'){title='房间已开场';body=`<h3>${kindName(data.room.kind)}</h3><div class="spacer"></div><p class="muted">菜单与社交原型在此交接到现有观战界面，不运行真实对局。</p><div class="form-actions">${button('demo-result','查看赛后衔接',{className:'primary'})}</div>`;}
  if(confirm)return `<div class="overlay confirm-overlay" data-dismiss="true"><section class="confirm" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${body}<div class="row end">${footer}</div></section></div>`;
  return `<div class="overlay" data-dismiss="true"><section class="drawer" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="drawer-head"><div class="row"><h2>${esc(title)}</h2>${headerExtra}</div>${ib('close','close','关闭')}</div>${type==='chat'?body:`<div class="drawer-body">${body}</div>`}</section></div>`;
}
function render(focus=true) {
  if(data.panel?.type==='chat'){const key=pair(data.actor,data.panel.id);data.readCursors[key]??={};data.readCursors[key][data.actor]=(data.messages[key]||[]).length;}
  const {view,id}=currentRoute();
  const content=view==='profile'?profile(id||data.actor):view==='friends'?friendsPage():view==='history'?history():view==='room'?roomPage():view==='result'?resultPage(id):view==='messages'?messagesPage():lobby();
  app.innerHTML=`<div class="shell">${topbar(view)}<div class="content-layout ${view==='friends'||view==='messages'?'no-rail':''}"><main class="main" id="main" tabindex="-1">${content}</main>${view==='friends'||view==='messages'?'':rail()}</div>${mobileNav(view)}${data.menu?userMenu():''}${panel()}</div>`;
  for(const node of app.querySelectorAll('.topbar,.content-layout,.mobile-nav,.popover'))node.inert=!!data.panel;
  document.querySelector('#perspective').value=data.actor;
  document.querySelector('#chat-scroll')?.scrollTo(0,100000);
  if(focus&&!data.panel)document.querySelector('#main')?.focus({preventScroll:true});
}
function addFriend(id) {
  if(isBlocked(id)){toast('请先解除拉黑');return;}
  const old=relation(id);if(old?.status==='accepted'){toast('已经是好友');return;}if(old?.status==='pending'){toast(old.from===data.actor?'申请已发送':'对方已经发来申请');return;}
  data.friendships=data.friendships.filter(r=>pair(r.a,r.b)!==pair(data.actor,id));
  data.friendships.push({a:data.actor,b:id,from:data.actor,status:'pending'});render(false);toast('好友申请已发送');
}
function createRoom(kind=data.mode) {
  if(!self().agentReady){open('agent');toast('先连接自己的 Agent');return false;}
  if(data.room?.status==='in_progress'){if(data.room.seats.includes(data.actor)){navigate('room');open('game-preview');}else toast('当前房间正在对局中');return false;}
  if(data.room?.status==='waiting'){
    if(data.room.seats.includes(data.actor)){navigate('room');return true;}
    toast('已有一间等待房间；可以用房间码或邀请加入');return false;
  }
  data.room={id:'room-'+Date.now(),code:'8A31F2',kind,host:data.actor,seats:[data.actor],scripts:0,status:'waiting'};navigate('room');return true;
}
function invite(id) {
  const room=data.room,q=p(id);
  if(!room||room.host!==data.actor||room.status!=='waiting'){toast('只有等待房间的房主可以邀请');return;}
  if(relation(id)?.status!=='accepted'||isBlocked(id)){toast('成为好友后才能邀玩');return;}
  if(q.invitePrivacy==='none'){toast('对方暂不接收邀请');return;}
  if(!q.online||presence(q.id).includes('对局中')){toast(q.online?'对方正在对局中':'对方当前离线');return;}
  if(room.seats.length+room.scripts>=capacity(room.kind)){toast('房间已满');return;}
  if(room.seats.includes(id)){toast('对方已经入座');return;}
  if(!data.invites.some(i=>i.from===data.actor&&i.to===id&&i.roomId===room.id&&i.status==='pending'))data.invites.push({id:'inv-'+Date.now(),from:data.actor,to:id,roomId:room.id,status:'pending'});
  render(false);toast('已邀请'+q.name);
}
function joinInvite(id) {
  const i=data.invites.find(q=>q.id===id),r=data.room;
  if(!i||i.to!==data.actor||i.status!=='pending'||!r||r.id!==i.roomId||r.status!=='waiting'){toast('邀请已失效');return;}
  if(isBlocked(i.from)||relation(i.from)?.status!=='accepted'){toast('好友关系已变更');return;}
  if(!self().agentReady){open('agent');toast('请先连接个人 Agent');return;}
  if(r.seats.length+r.scripts>=capacity(r.kind)){toast('房间已满');return;}
  if(!r.seats.includes(data.actor))r.seats.push(data.actor);i.status='accepted';navigate('room');toast('已入座，等待房主开局');
}
async function copy(text,done) { try {await navigator.clipboard.writeText(text);toast(done);}catch{toast(text);} }
app.addEventListener('click',event=>{
  const b=event.target.closest('[data-action]');
  if(!b){if(event.target.matches('[data-dismiss]'))close();else if(data.menu&&!event.target.closest('.popover')){data.menu=false;render(false);}return;}
  if(b.disabled)return;
  const action=b.dataset.action,id=b.dataset.id;data.error='';
  switch(action){
    case 'lobby':navigate('lobby');break;
    case 'friends':data.friendTab='friends';navigate('friends');break;
    case 'history':navigate('history');break;
    case 'messages':navigate('messages');break;
    case 'my-profile':navigate('profile',data.actor);break;
    case 'profile':navigate('profile',id);break;
    case 'back':navigate('lobby');break;
    case 'mode-poker':data.mode='poker';render(false);break;
    case 'mode-wolf':data.mode='wolf';render(false);break;
    case 'filter':data.historyFilter=id;render(false);break;
    case 'friend-tab':data.friendTab=id;data.search='';render(false);break;
    case 'requests':data.friendTab='requests';navigate('friends');break;
    case 'recent-players':data.friendTab='recent';navigate('friends');break;
    case 'user-menu':data.menu=!data.menu;render(false);break;
    case 'settings':data.settingTab='privacy';open('settings');break;
    case 'setting-tab':data.settingTab=id;render(false);break;
    case 'notifications':open('notifications');break;
    case 'chat':open('chat',id);break;
    case 'close':close();break;
    case 'edit-profile':data.selectedAvatar=self().avatar;open('edit-profile');break;
    case 'avatar':{
      data.selectedAvatar=Number(id);for(const n of document.querySelectorAll('.avatar-option'))n.classList.toggle('selected',n.dataset.id===id);break;
    }
    case 'add-search':data.search='';open('add-search');break;
    case 'add-friend':addFriend(id);break;
    case 'accept-friend':{const r=relation(id);if(r?.status==='pending'&&r.from!==data.actor){r.status='accepted';render(false);toast('你和'+p(id).name+'成为好友了');}break;}
    case 'reject-friend':case 'cancel-friend':data.friendships=data.friendships.filter(r=>pair(r.a,r.b)!==pair(data.actor,id));render(false);toast(action==='reject-friend'?'已忽略申请':'已撤回申请');break;
    case 'dismiss-letter':data.letters.find(l=>l.id===id).dismissed=true;render(false);toast('来信已收起');break;
    case 'create-room':createRoom();break;
    case 'quick-invite':{
      if(isBlocked(id)||relation(id)?.status!=='accepted'){toast('成为好友后可以邀玩');break;}
      if(!p(id).online||presence(id).includes('对局中')){toast(p(id).online?'对方正在对局中':'对方当前离线');break;}
      if(data.room?.host===data.actor&&data.room.status==='waiting'){invite(id);navigate('room');}else if(createRoom())invite(id);break;
    }
    case 'invite-friends':open('invite-friends');break;
    case 'invite-person':invite(id);break;
    case 'accept-invite':joinInvite(id);break;
    case 'decline-invite':data.invites.find(i=>i.id===id).status='declined';render(false);toast('已婉拒这次邀请');break;
    case 'open-room':navigate('room');break;
    case 'join-room':{
      const r=data.room;if(!r||r.status!=='waiting'){toast('房间已开局或已结束');break;}if(!self().agentReady){open('agent');break;}if(r.seats.length+r.scripts>=capacity(r.kind)){toast('房间已满');break;}
      if(!r.seats.includes(data.actor))r.seats.push(data.actor);render();toast('已入座');break;
    }
    case 'join-code':open('join-code');break;
    case 'copy-room':void copy(data.room.code,'房间码已复制');break;
    case 'copy-uid':void copy(p(id).uid,'UID 已复制');break;
    case 'fill-scripts':{
      if(data.room?.host!==data.actor)break;
      data.room.scripts=capacity(data.room.kind)-data.room.seats.length;render(false);toast('空位已用演示席补齐');break;
    }
    case 'start-game':{
      if(data.room?.host!==data.actor||data.room.seats.length+data.room.scripts<capacity(data.room.kind)||!data.room.seats.every(selfReady))break;
      data.room.status='in_progress';open('game-preview');break;
    }
    case 'leave-room':open('leave-room');break;
    case 'confirm-leave':{
      if(data.room.host===data.actor){data.room=null;data.invites=[];toast('房间已取消');}else{data.room.seats=data.room.seats.filter(id=>id!==data.actor);toast('已退出房间');}
      navigate('lobby');break;
    }
    case 'rematch':createRoom();break;
    case 'result':navigate('result',id);break;
    case 'demo-result':data.room=null;navigate('result',myGames()[0]?.id||'g1');break;
    case 'replay':open('replay',id);break;
    case 'rules':open('rules');break;
    case 'agent':open('agent');break;
    case 'toggle-agent':self().agentReady=!self().agentReady;render(false);toast(self().agentReady?'已模拟连接':'已模拟断开');break;
    case 'person-menu':open('person-menu',id);break;
    case 'block-confirm':open('block-confirm',id);break;
    case 'remove-confirm':open('remove-confirm',id);break;
    case 'block':{
      if(!self().blocked.includes(id))self().blocked.push(id);data.friendships=data.friendships.filter(r=>pair(r.a,r.b)!==pair(data.actor,id));
      data.invites.forEach(i=>{if(pair(i.from,i.to)===pair(data.actor,id))i.status='declined';});close();toast('已拉黑'+p(id).name);break;
    }
    case 'unblock':self().blocked=self().blocked.filter(q=>q!==id);render(false);toast('已解除拉黑');break;
    case 'remove':data.friendships=data.friendships.filter(r=>pair(r.a,r.b)!==pair(data.actor,id));close();toast('已解除好友关系');break;
    case 'report':open('report',id);break;
    case 'password':open('password');break;
    case 'logout':open('logout');break;
    case 'confirm-logout':close();navigate('lobby');toast('退出操作已演示，正式账号未改变');break;
  }
});
app.addEventListener('submit',event=>{
  const form=event.target.closest('form[data-form]');if(!form)return;event.preventDefault();const values=new FormData(form);
  if(form.dataset.form==='edit-profile'){
    const name=String(values.get('name')).trim();if(!name){toast('请输入昵称');return;}
    self().name=name;self().bio=String(values.get('bio')).trim();self().avatar=data.selectedAvatar;close();navigate('profile',data.actor);toast('资料已保存到原型');
  }
  if(form.dataset.form==='find-person') {data.search=String(values.get('query')).trim();render(false);}
  if(form.dataset.form==='chat'){
    const id=form.dataset.id,q=p(id),text=String(values.get('message')).trim();if(!text)return;
    if(relation(id)?.status!=='accepted'||isBlocked(id)||!q.dm){toast('当前不能向对方发送消息');return;}
    const key=pair(data.actor,id);data.messages[key]??=[];data.messages[key].push({from:data.actor,text,time:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})});render(false);document.querySelector('.chat-compose textarea')?.focus();
  }
  if(form.dataset.form==='join-code'){
    const code=String(values.get('code')).trim().toUpperCase();
    if(!data.room||data.room.code!==code){data.error='未找到这个房间，请核对房间码。';render(false);document.querySelector('#room-code')?.focus();return;}
    navigate('room');
  }
  if(form.dataset.form==='report'){close();toast('举报流程已演示，未向服务器提交');}
});
app.addEventListener('input',event=>{
  if(!['rail-search','friend-search'].includes(event.target.id))return;
  data.search=event.target.value;
  if(event.target.id==='rail-search'){
    for(const row of document.querySelectorAll('#rail-people .friend-row')){const id=row.querySelector('[data-id]').dataset.id,q=p(id);row.hidden=!(q.name+q.agent+q.uid).toLowerCase().includes(data.search.toLowerCase());}
  } else {
    const qs=data.friendTab==='recent'?[...new Set(myGames().flatMap(g=>g.players).filter(id=>id!==data.actor&&!isBlocked(id)))].map(p):friends();
    document.querySelector('#friend-results').innerHTML=qs.filter(q=>(q.name+q.agent+q.uid).toLowerCase().includes(data.search.toLowerCase())).map(q=>personRow(q,{recent:data.friendTab==='recent'})).join('')||'<div class="empty"><p>没有找到这位玩家</p></div>';
  }
});
app.addEventListener('change',event=>{
  const key=event.target.dataset.setting;if(!key)return;
  self()[key]=event.target.type==='checkbox'?event.target.checked:event.target.value;
  if(key==='motion')document.documentElement.style.setProperty('--motion',self()[key]?'0ms':'150ms');
  toast('设置已保存到原型');
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'){if(data.panel){event.preventDefault();close();}else if(data.menu){data.menu=false;render(false);}return;}
  if(event.key==='Enter'&&event.target.matches('.chat-compose textarea')&&!event.shiftKey){event.preventDefault();event.target.closest('form').requestSubmit();}
  if(event.key==='Tab'&&data.panel){const nodes=Array.from(document.querySelectorAll('[role="dialog"] button:not(:disabled),[role="dialog"] input,[role="dialog"] textarea,[role="dialog"] select'));const first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&(document.activeElement===first||!document.querySelector('[role="dialog"]').contains(document.activeElement))){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}
});
document.querySelector('#perspective').addEventListener('change',event=>{data.actor=event.target.value;data.panel=null;data.menu=false;data.search='';data.friendTab='friends';navigate('lobby');render();toast('当前视角：'+self().name);});
document.querySelector('#reset').addEventListener('click',()=>{data=structuredClone(base);document.documentElement.style.removeProperty('--motion');navigate('lobby');render();toast('原型已重置');});
window.addEventListener('hashchange',()=>render());
render(false);
