import { installGameTheme, decorateGameControl } from './GameTheme';
import { request } from '../net/TableClient';
import { ensureProfile, finishAccountChange } from '../net/PlayerClient';
import type { AuthDestination } from '../net/AuthReturn';
import { loadPokerAssets, pokerDomArtwork } from './poker/PokerAssets';

// Authentication is a separate screen. No profile/sidebar/private requests mount here.
export function openAuthPanel(destination: AuthDestination, onClose: () => void): () => void {
  const root = document.createElement('div'); root.className = 'tavern-auth';
  const prior = document.activeElement as HTMLElement | null, abort = new AbortController();
  let closed = false, busy = false, mode: 'login' | 'register' = 'login', username = '', nickname = '';
  root.innerHTML = `<style>
    .tavern-auth{text-align:left;position:fixed;inset:0;z-index:1200;background:#16382d center/cover;color:#edf2eb;font:16px/1.6 "Microsoft YaHei",sans-serif;display:flex;flex-direction:column;overflow:auto;overscroll-behavior:contain}.tavern-auth *{box-sizing:border-box}
    .tavern-auth header{display:flex;justify-content:space-between;align-items:center;padding:22px 32px;border-bottom:1px solid #b2d3bf28}.tavern-auth header span{font-size:22px}.tavern-auth main{width:min(420px,calc(100% - 40px));margin:auto;padding:48px 0}.tavern-auth h1{font-size:36px;font-weight:500;margin:0 0 28px}.tavern-auth .modes{display:flex;gap:24px;margin-bottom:24px}.tavern-auth button{min-height:44px;border:0;border-radius:5px;padding:10px 18px;color:inherit;background:#bfd9cd12;font:inherit;cursor:pointer}.tavern-auth .modes button{padding:6px 0;background:transparent;border-bottom:2px solid transparent;border-radius:0;color:#b7c9c1}.tavern-auth .modes button[aria-pressed=true]{border-color:#94d9b8;color:#edf2eb}.tavern-auth label{display:block;margin:18px 0 7px}.tavern-auth input{display:block;width:100%;min-height:50px;border:1px solid #718e80;border-radius:5px;padding:10px 12px;background:#112c24;color:inherit;font:inherit}.tavern-auth button.primary{margin-top:28px;width:100%;background:#94d9b8;color:#15372a}.tavern-auth :focus-visible{outline:3px solid #b5f1d8;outline-offset:3px}.tavern-auth :disabled{opacity:.55;cursor:default}.tavern-auth .error{color:#ffbbae;min-height:26px;margin:12px 0 0;overflow-wrap:anywhere}
    @media(max-width:600px){.tavern-auth header{padding:16px 20px}.tavern-auth main{padding:32px 0}.tavern-auth h1{font-size:30px}}
  </style><section role="dialog" aria-modal="true" aria-label="账号登录"><header><span>账号</span></header><main></main></section>`;
  // The section fills the screen without a second modal container.
  const section = root.querySelector('section') as HTMLElement; section.style.cssText='display:flex;flex-direction:column;min-height:100%;flex:1';
  const header = root.querySelector('header')!, main = root.querySelector('main')!;
  function close() { if (closed) return; closed=true;abort.abort();document.removeEventListener('keydown',keyboard,true);root.remove();prior?.focus();onClose(); }
  function button(parent: Element, label: string, action: () => void) { const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;decorateGameControl(b,label);parent.append(b);return b; }
  button(header,'返回',close);
  function keyboard(event: KeyboardEvent) {
    event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();}
    if(event.key==='Tab'){const controls=Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled)'));const first=controls[0],last=controls[controls.length-1];if(event.shiftKey&&(document.activeElement===first||!root.contains(document.activeElement))){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||!root.contains(document.activeElement))){event.preventDefault();first?.focus();}}
  }
  function render() {
    main.replaceChildren();const title=document.createElement('h1');title.textContent=mode==='login'?'登录账号':'注册账号';main.append(title);
    const modes=document.createElement('div');modes.className='modes';main.append(modes);
    for(const [kind,label] of [['login','登录'],['register','注册']] as const){const b=button(modes,label,()=>{mode=kind;render();});b.setAttribute('aria-pressed',String(mode===kind));}
    const form=document.createElement('form');main.append(form);
    function field(label: string, type: string, autocomplete: string, value='') {const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement('input');input.type=type;input.setAttribute('autocomplete',autocomplete);input.required=true;input.value=value;wrap.append(input);form.append(wrap);return input;}
    const name=field('账号','text','username',username);name.maxLength=24;name.pattern='[a-zA-Z0-9_]{3,24}';name.title='3–24 位字母、数字或下划线';name.autocapitalize='none';name.spellcheck=false;name.oninput=()=>{username=name.value;};
    const display=mode==='register'?field('昵称','text','nickname',nickname):null;if(display){display.maxLength=30;display.oninput=()=>{nickname=display.value;};}
    const password=field(mode==='register'?'密码（至少 10 位）':'密码','password',mode==='register'?'new-password':'current-password');password.maxLength=128;if(mode==='register')password.minLength=10;
    const submit=button(form,mode==='login'?'登录':'注册并登录',()=>{});submit.type='submit';submit.className='primary';
    const error=document.createElement('p');error.className='error';error.setAttribute('role','alert');form.append(error);
    form.onsubmit=async event=>{event.preventDefault();if(busy||closed)return;busy=true;error.textContent='';const kind=mode;for(const control of Array.from(root.querySelectorAll<HTMLButtonElement|HTMLInputElement>('button,input')))control.disabled=true;
      try{if(kind==='register')await ensureProfile();await request('/player/account/'+kind,{method:'POST',body:JSON.stringify({username:name.value,password:password.value,...(display?{display_name:display.value}:{})}),signal:abort.signal});password.value='';if(!closed)finishAccountChange(destination);}
      catch(e){if(!closed){error.textContent=(e as Error).message;password.value='';password.focus();}}
      finally{busy=false;if(!closed)for(const control of Array.from(root.querySelectorAll<HTMLButtonElement|HTMLInputElement>('button,input')))control.disabled=false;if(error.textContent)password.focus();}
    };name.focus();
  }
  installGameTheme(root);document.body.append(root);document.addEventListener('keydown',keyboard,true);render();
  void loadPokerAssets().then(()=>{if(!closed){const felt=pokerDomArtwork().felt;if(felt)root.style.backgroundImage='url('+JSON.stringify(felt)+')';}});
  return close;
}
