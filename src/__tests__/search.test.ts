import type { ChatMessage, ChatThread } from '../domain/types';
import { highlight, searchChats } from '../lib/search';

const m = (id: string, threadId: string, text: string, sentAt: string, author = 'Coach'): ChatMessage => ({ id, threadId, author, text, sentAt });
const t = (id: string, title: string, last?: ChatMessage): ChatThread => ({
  id, accountId: 'a', teamId: 'x', provider: 'teamsnap', remoteId: id, title, updatedAt: '', unread: 0, canSend: false, lastMessage: last,
});

describe('searchChats', () => {
  const a1 = m('1', 'a', 'Bring white jerseys Saturday', '2026-11-20T10:00:00Z');
  const a2 = m('2', 'a', 'Jersey swap after practice', '2026-11-25T10:00:00Z', 'Joé');
  const b1 = m('3', 'b', 'Hotel block for the tournament', '2026-11-22T10:00:00Z');
  const threads = [t('a', 'NH10U-2 · Team Chat', a2), t('b', '8U BLUE SMITH · Messages', b1), t('c', 'Tournament hotel info')];
  const messages = { a: [a1, a2], b: [b1] };

  it('finds messages newest first, without duplicating the last message', () => {
    expect(searchChats('jersey', threads, messages).map((h) => h.message?.id)).toEqual(['2', '1']);
  });
  it('needs every word, in any order, ignoring case and accents', () => {
    expect(searchChats('TOURNAMENT hotel', threads, messages).map((h) => h.message?.id ?? h.thread.id)).toEqual(['3', 'c']);
    expect(searchChats('joe swap', threads, messages).map((h) => h.message?.id)).toEqual(['2']);
  });
  it('returns nothing for an empty query', () => expect(searchChats('  ', threads, messages)).toEqual([]));
});

describe('highlight', () => {
  it('marks every match', () => {
    expect(highlight('Jersey and jerseys', 'jersey')).toEqual([
      { text: 'Jersey', match: true }, { text: ' and ', match: false }, { text: 'jersey', match: true }, { text: 's', match: false },
    ]);
  });
});
