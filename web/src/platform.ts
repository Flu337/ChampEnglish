interface WebApp {
  initData:string; ready():void; expand():void; openInvoice(url:string,cb:(status:string)=>void):void;
  HapticFeedback?:{notificationOccurred(kind:'success'|'error'|'warning'):void;selectionChanged():void};
  BackButton?:{show():void;hide():void;onClick(fn:()=>void):void;offClick(fn:()=>void):void};
}
interface AdController {show():Promise<{done:boolean;error:boolean}>}
declare global {
  interface Window {Telegram?:{WebApp:WebApp}; Adsgram?:{init(options:{blockId:string}):AdController}}
}
const scripts=new Map<string,Promise<void>>();
function load(src:string){
  if(!scripts.has(src))scripts.set(src,new Promise<void>((ok,fail)=>{
    const s=document.createElement('script');
    const timer=window.setTimeout(()=>{s.remove();fail(new Error('Не удалось загрузить сервис. Попробуй ещё раз.'));},9000);
    s.src=src;s.async=true;
    s.onload=()=>{clearTimeout(timer);ok();};
    s.onerror=()=>{clearTimeout(timer);s.remove();fail(new Error('Сервис недоступен. Проверь подключение.'));};
    document.head.append(s);
  }).catch(e=>{scripts.delete(src);throw e;}));
  return scripts.get(src)!;
}
export const tg=()=>window.Telegram?.WebApp;
export async function initTelegram(){
  if(!tg() && (!['localhost','127.0.0.1','[::1]'].includes(location.hostname) || /tgWebApp/i.test(location.hash)))
    await load('https://telegram.org/js/telegram-web-app.js');
  tg()?.ready();tg()?.expand();
}
export async function showAd(blockId:string){
  if(!window.Adsgram)await load('https://sad.adsgram.ai/js/sad.min.js');
  const result=await window.Adsgram?.init({blockId}).show();
  if(!result?.done || result.error)throw new Error('Просмотр не завершён. Награда пока не начислена.');
}
export class ApiError extends Error {constructor(public code:string,message:string){super(message);}}
export async function api<T>(url:string,body?:object):Promise<T>{
  const r=await fetch(`/api/${url}`,{method:body?'POST':'GET',cache:'no-store',
    headers:{'x-telegram-init-data':tg()?.initData??'',...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined});
  if(!r.ok){
    const e=await r.json().catch(()=>({}));throw new ApiError(e.code??'NETWORK',e.message??'Сервис недоступен. Попробуй ещё раз.');
  }
  return r.json();
}
export const haptic=(ok:boolean)=>tg()?.HapticFeedback?.notificationOccurred(ok?'success':'error');
