import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { config } from './config';

export class GameError extends Error {
  constructor(public code:string, message:string, public status=409){super(message);}
}
export interface Identity {id:number; first_name:string; username?:string}
const unauthorized = () => new GameError('AUTH','Открой приложение заново через Telegram.',401);
export function identify(initData:string, now=Date.now()):Identity {
  if (!initData && config.dev) return {id:896476621, first_name:'Путешественник'};
  const data = new URLSearchParams(initData);
  const hash = data.get('hash') ?? '';
  if (!/^[a-f\d]{64}$/i.test(hash) || new Set(data.keys()).size!==data.size) throw unauthorized();
  data.delete('hash');
  data.sort();
  const check = [...data].map(([k,v])=>`${k}=${v}`).join('\n');
  const key = createHmac('sha256','WebAppData').update(config.BOT_TOKEN).digest();
  const signature = createHmac('sha256',key).update(check).digest();
  if (!timingSafeEqual(signature,Buffer.from(hash,'hex'))) throw unauthorized();
  const age = now/1000-Number(data.get('auth_date'));
  if (!Number.isFinite(age) || age < -60 || age > 86400) throw unauthorized();
  try {
    return z.object({id:z.number().int().positive().safe(),first_name:z.string(),username:z.string().optional()})
      .parse(JSON.parse(data.get('user') ?? 'null'));
  } catch {throw unauthorized();}
}
