import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const MAIL_PORT = 3113;
export const MAIL_API = 'http://127.0.0.1:3114';
/** What `npm run dev` prints during the tests. */
export const DEV_LOG = join(tmpdir(), 'alfred-dev-e2e.log');

/** Waits for a link of the given kind in some text that keeps changing. */
export async function waitForLink(kind: 'confirm' | 'reset', read: () => Promise<string>): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const links = (await read()).match(new RegExp(`http://localhost:\\d+/${kind}/[\\w-]+(\\?invite=[\\w-]+)?`, 'g'));
    if (links) return links.at(-1)!;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No ${kind} link arrived`);
}
export const emailedLink = (kind: 'confirm' | 'reset', to: string) =>
  waitForLink(kind, async () => (await fetch(`${MAIL_API}/?to=${encodeURIComponent(to)}`)).text());
