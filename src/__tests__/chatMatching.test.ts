import type { CapturedMessage } from '../../modules/sideline-notifications';
import { bestChatFor } from '../lib/chatMatch';
import { buildGcThreads, matchTeam, toChatMessages } from '../store/gcChat';
import { buildTsThreads, splitConversation, tsMessages } from '../store/tsChat';
import { team } from './fixtures';

const msg = (over: Partial<CapturedMessage>): CapturedMessage => ({
  id: Math.random().toString(36), pkg: 'com.gc.teammanager', conversation: 'c', sender: 'Coach', text: 'hi',
  postedAt: Date.UTC(2026, 10, 28, 15), mine: false, canReply: false, ...over,
});

describe('bestChatFor (TeamSnap notification names → team)', () => {
  const chats = ['Will Bookwalter to Team Chat', '8U Thanksgiving Saracena', 'Puck Bearers (Thanksgiving Tournament)'];
  it('matches the team name exactly', () => {
    expect(bestChatFor('8U Thanksgiving Saracena', chats)).toBe('8U Thanksgiving Saracena');
  });
  it('ignores case and spacing', () => {
    expect(bestChatFor(' puck bearers (thanksgiving tournament) ', chats)).toBe('Puck Bearers (Thanksgiving Tournament)');
  });
  it('does not match a sender line to an unrelated team', () => {
    expect(bestChatFor('8U BLUE SMITH', chats)).toBeUndefined();
  });
});

describe('GameChanger chats', () => {
  const teams = [team('g1', '8U Blue Smith', 'gamechanger'), team('g2', '2016 Hawks', 'gamechanger'), team('s1', '8U Blue Smith')];
  it('matches a conversation to a GameChanger team only', () => {
    expect(matchTeam('8U Blue Smith', teams)?.id).toBe('g1');
    expect(matchTeam('Hawks 2016 parents', teams)?.id).toBe('g2');
    expect(matchTeam('Carpool', teams)).toBeUndefined();
  });
  it('builds threads from GameChanger messages only, with unread counts', () => {
    const list = [
      msg({ conversation: '8U Blue Smith' }),
      msg({ conversation: '8U Blue Smith', postedAt: Date.UTC(2026, 10, 28, 16), canReply: true }),
      msg({ pkg: 'com.teamsnap.teamsnap', conversation: 'X\u001FTeam Chat' }),
    ];
    const [t, ...rest] = buildGcThreads(list, teams, {}, {});
    expect(rest).toHaveLength(0);
    expect(t.teamId).toBe('g1');
    expect(t.unread).toBe(2);
    expect(t.canSend).toBe(true);
  });
  it('drops the notification echo of a reply Benched Parents already recorded', () => {
    const at = Date.UTC(2026, 10, 28, 15);
    const list = [
      msg({ id: 'sideline:1', conversation: 'c', sender: 'You', text: 'On my way', mine: true, postedAt: at }),
      msg({ id: 'gc:2', conversation: 'c', sender: 'You', text: 'On my way', mine: true, postedAt: at + 1000 }),
    ];
    expect(toChatMessages(list, 'c').map((m) => m.id)).toEqual(['sideline:1']);
  });
});

describe('TeamSnap chats', () => {
  const teams = [team('s1', '8U BLUE SMITH'), team('s2', 'NH10U-2')];
  const conv = '8U Blue Smith\u001FTeam Chat';
  it('splits team and chat names', () => {
    expect(splitConversation(conv)).toEqual({ team: '8U Blue Smith', chat: 'Team Chat' });
    expect(splitConversation('Solo')).toEqual({ team: '', chat: 'Solo' });
  });
  it('builds read-only threads for connected TeamSnap teams', () => {
    const list = [
      msg({ pkg: 'com.teamsnap.teamsnap', conversation: conv, sender: 'Joe', text: 'Bus at 7' }),
      msg({ pkg: 'com.teamsnap.teamsnap', conversation: 'Other Team\u001FTeam Chat' }),
      msg({ conversation: conv }),
    ];
    const threads = buildTsThreads(list, teams, {});
    expect(threads).toHaveLength(1);
    expect(threads[0]).toMatchObject({ teamId: 's1', title: '8U BLUE SMITH · Team Chat', canSend: false, unread: 1 });
    expect(tsMessages(list, conv).map((m) => m.text)).toEqual(['Bus at 7']);
  });
  it('counts only messages after the last read time as unread', () => {
    const list = [msg({ pkg: 'com.teamsnap.teamsnap', conversation: conv })];
    const read = { [`tsn:${conv}`]: new Date(Date.UTC(2026, 10, 29)).toISOString() };
    expect(buildTsThreads(list, teams, read)[0].unread).toBe(0);
  });
});

describe('TeamSnap unread-count notifications', () => {
   
  const ts = require('../store/tsChat') as typeof import('../store/tsChat');
  const conv = 'NH10U-2\u001FTeam Chat';
  const cap = (id: string, text: string, at: number, sender = 'Pat Parent') =>
    ({ id, pkg: ts.TS_PKG, conversation: conv, sender, text, postedAt: at, mine: false, canReply: false });

  it('recognizes TeamSnap count summaries', () => {
    expect(ts.unreadCount('3 unread messages')).toBe(3);
    expect(ts.unreadCount('2 New Messages')).toBe(2);
    expect(ts.unreadCount('We have 3 unread messages to discuss')).toBeUndefined();
    expect(ts.unreadCount('Practice is at 5')).toBeUndefined();
  });

  it('shows a growing pile of counts as one notice, not as messages', () => {
    const msgs = ts.tsMessages([
      cap('a', 'See everyone at 8', 1000),
      cap('b', '2 unread messages', 2000),
      cap('c', '3 unread messages', 3000, 'Sam Other'),
      cap('d', 'Bring white jerseys', 4000),
    ], conv);
    expect(msgs.map((m) => m.text)).toEqual(['See everyone at 8', '3 messages to read in TeamSnap', 'Bring white jerseys']);
    expect(msgs[1]).toMatchObject({ missed: 3, author: 'Sam Other' });
  });
});
