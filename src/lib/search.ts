import type { ChatMessage, ChatThread } from '../domain/types';

export interface SearchHit {
  thread: ChatThread;
  /** The matching message, or undefined when only the chat's name matched. */
  message?: ChatMessage;
}

const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Finds chats and messages containing every word of [query] (any order, ignoring case and
 * accents). Matching messages come newest first; chats matched only by name come last.
 */
export function searchChats(query: string, threads: ChatThread[], messages: Record<string, ChatMessage[]>, limit = 100): SearchHit[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hit = (s: string) => { const n = norm(s); return words.every((w) => n.includes(w)); };

  const msgHits: SearchHit[] = [];
  const seen = new Set<string>();
  for (const thread of threads) {
    const list = [...(messages[thread.id] ?? []), ...(thread.lastMessage ? [thread.lastMessage] : [])];
    for (const m of list) {
      if (seen.has(m.id) || m.pending || m.failed) continue;
      seen.add(m.id);
      if (hit(`${m.author} ${m.text}`)) msgHits.push({ thread, message: m });
    }
  }
  msgHits.sort((a, b) => b.message!.sentAt.localeCompare(a.message!.sentAt));

  const withMsg = new Set(msgHits.map((h) => h.thread.id));
  const nameHits = threads.filter((t) => !withMsg.has(t.id) && hit(t.title)).map((thread) => ({ thread }));
  return [...msgHits, ...nameHits].slice(0, limit);
}

/** Splits [text] into plain and matching parts for highlighting. */
export function highlight(text: string, query: string): { text: string; match: boolean }[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [{ text, match: false }];
  const n = norm(text);
  // norm() keeps length for most Latin text; fall back to no highlight if it doesn't.
  if (n.length !== text.length) return [{ text, match: false }];
  const mark = new Array<boolean>(text.length).fill(false);
  for (const w of words) for (let i = n.indexOf(w); i >= 0; i = n.indexOf(w, i + 1)) mark.fill(true, i, i + w.length);
  const out: { text: string; match: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = out[out.length - 1];
    if (last && last.match === mark[i]) last.text += text[i]; else out.push({ text: text[i], match: mark[i] });
  }
  return out;
}
