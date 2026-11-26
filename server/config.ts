import 'dotenv/config';
import { z } from 'zod';

const env = z.object({
  BOT_TOKEN:z.string().min(1), ADMIN_TELEGRAM_ID:z.string().regex(/^\d+$/),
  PRO_PRICE_STARS:z.coerce.number().int().positive().default(75),
  WEBAPP_URL:z.string().url(), DEV_MODE:z.enum(['true','false']).default('false'),
  ADSGRAM_BLOCK_ID:z.string().default(''), ADSGRAM_CALLBACK_SECRET:z.string().default(''),
  BOT_POLLING:z.enum(['true','false']).optional(), PORT:z.coerce.number().default(3001),
  HOST:z.string().default('127.0.0.1'),
  SERVE_WEB:z.enum(['true','false']).default('false')
}).parse(process.env);
export const config = {...env, dev:env.DEV_MODE==='true', adminId:BigInt(env.ADMIN_TELEGRAM_ID)};
const url = new URL(config.WEBAPP_URL);
if (config.dev && !['localhost','127.0.0.1','[::1]'].includes(url.hostname))
  throw new Error('Use DEV_MODE=false for a public WEBAPP_URL.');
if (!config.dev && url.protocol!=='https:') throw new Error('Telegram requires an HTTPS WEBAPP_URL.');
if (config.ADSGRAM_BLOCK_ID && config.ADSGRAM_CALLBACK_SECRET.length<24)
  throw new Error('Set ADSGRAM_CALLBACK_SECRET (24+ characters) and the AdsGram Reward URL.');
export const polling = env.BOT_POLLING ? env.BOT_POLLING==='true' : url.protocol==='https:';
