import type { ChatMessage, ChatThread, ProviderId, Rsvp, SportEvent, Team, RosterMember } from '../domain/types';
import { addDays, addMinutes, startOfDay, uid } from '../lib/dates';
import type { ProviderAdapter, ProviderContext } from './types';

/**
 * Realistic sample data for two kids on four teams across GameChanger and TeamSnap,
 * with every capability turned on. Lets you try the full experience — including
 * replying to chats and RSVPing — before connecting real accounts.
 */

interface DemoTeam {
  key: string;
  name: string;
  sport: string;
  kid: string;
  source: ProviderId;
  field: string;
  /** weekday (0=Sun) → [hour, minute, durationMin, kind] */
  slots: [number, number, number, number, 'game' | 'practice'][];
  opponents: string[];
}

const TEAMS: DemoTeam[] = [
  { key: 'thunder', name: 'Thunder 10U Softball', sport: 'Softball', kid: 'Maya', source: 'gamechanger', field: 'Lincoln Park Field 2',
    slots: [[2, 17, 30, 90, 'practice'], [6, 11, 0, 90, 'game']], opponents: ['Lightning', 'Diamond Dolls', 'Fury', 'Comets'] },
  { key: 'riverside', name: 'Riverside FC U10 Girls', sport: 'Soccer', kid: 'Maya', source: 'teamsnap', field: 'Riverside Sports Complex',
    slots: [[4, 18, 0, 75, 'practice'], [6, 9, 0, 75, 'game']], opponents: ['Eastside United', 'Galaxy SC', 'Rapids', 'Storm FC'] },
  { key: 'cubs', name: 'Cubs 8U Baseball', sport: 'Baseball', kid: 'Leo', source: 'gamechanger', field: 'Memorial Diamond',
    slots: [[1, 17, 30, 75, 'practice'], [6, 9, 30, 90, 'game']], opponents: ['Rockies', 'Pirates', 'Mets', 'Orioles'] },
  { key: 'hoops', name: 'Hoopsters Rec Basketball', sport: 'Basketball', kid: 'Leo', source: 'teamsnap', field: 'YMCA Gym B',
    slots: [[3, 18, 30, 60, 'practice'], [0, 13, 0, 60, 'game']], opponents: ['Ballers', 'Net Ninjas', 'Swish', 'Dunkers'] },
];

const THREADS: { teamKey: string; key: string; title: string; msgs: [string, string, number][] }[] = [
  { teamKey: 'thunder', key: 'team', title: 'Thunder Parents', msgs: [
    ['Coach Dana', 'Great hustle at practice tonight! Remember helmets with face guards Saturday.', 600],
    ['Jen (Ava\'s mom)', 'Can anyone take Ava to the game? We have a conflict.', 95],
    ['Mark (Sophie\'s dad)', 'We can grab her, we\'re 5 min away.', 80],
    ['Coach Dana', 'Snack sign-up for Saturday is still open — need one more family 🍊', 22],
  ] },
  { teamKey: 'riverside', key: 'team', title: 'Riverside FC U10 Girls', msgs: [
    ['Coach Luis', 'Field 3 this week, not field 1. Arrive 30 min early for warmups.', 1440],
    ['Priya (Zoe\'s mom)', 'Is the tournament on the 14th confirmed?', 300],
    ['Coach Luis', 'Yes! Schedule will be posted by Thursday.', 240],
  ] },
  { teamKey: 'riverside', key: 'carpool', title: 'Riverside Carpool', msgs: [
    ['Sam (Ella\'s dad)', 'I can drive Thursday practice, have room for 2.', 180],
  ] },
  { teamKey: 'cubs', key: 'team', title: 'Cubs 8U', msgs: [
    ['Coach Mike', 'Picture day is next Saturday before the game. Full uniform please!', 2000],
    ['Coach Mike', 'Rain update: game is ON for Saturday. Field is draining well.', 45],
  ] },
  { teamKey: 'hoops', key: 'team', title: 'Hoopsters', msgs: [
    ['Coach Tasha', 'Who can bring the water cooler Sunday?', 3000],
    ['You', 'We can bring it!', 2900],
    ['Coach Tasha', 'Thanks! 🙌', 2890],
  ] },
];

// Module-level state so replies and RSVPs persist while the app runs.
const messages = new Map<string, ChatMessage[]>();
const rsvps = new Map<string, Rsvp>();
const lastSeenByThread = new Map<string, number>();

function teamId(ctx: ProviderContext, key: string) {
  return `${ctx.account.id}:${key}`;
}

function seedMessages(ctx: ProviderContext) {
  if (messages.size) return;
  const now = new Date();
  for (const t of THREADS) {
    const threadId = `${ctx.account.id}:${t.teamKey}:${t.key}`;
    messages.set(threadId, t.msgs.map(([author, text, minsAgo]) => ({
      id: uid('m'), threadId, author, text, sentAt: addMinutes(now, -minsAgo).toISOString(), mine: author === 'You',
    })));
    // Everything older than ~2h counts as already read in the demo.
    lastSeenByThread.set(threadId, addMinutes(now, -120).getTime());
  }
}

export const demoAdapter: ProviderAdapter = {
  capabilities: { schedule: true, chatRead: true, chatSend: true, rsvp: true },

  async fetchRoster(_ctx, team) {
    const first = ['Ava', 'Ben', 'Cara', 'Dev', 'Eli', 'Finn', 'Gia', 'Hugo', 'Iris', 'Jack', 'Kai', 'Lena'];
    const players: RosterMember[] = first.map((f, i) => ({
      id: `${team.remoteId}-p${i}`, name: `${f} Sample`, firstName: f, jersey: String((i * 7) % 30 + 2), role: 'player',
      position: i === 0 ? 'G' : i % 3 === 0 ? 'D' : 'F',
    }));
    if (team.suggestedKid) players[1] = { ...players[1], name: `${team.suggestedKid} Sample`, firstName: team.suggestedKid };
    return [...players, { id: `${team.remoteId}-c`, name: 'Coach Sample', role: 'staff', title: 'Head Coach' }];
  },

  async fetchTeams(ctx) {
    return TEAMS.map<Team>((t) => ({
      id: teamId(ctx, t.key), accountId: ctx.account.id, provider: t.source, remoteId: t.key,
      name: t.name, sport: t.sport, suggestedKid: t.kid,
    }));
  },

  async fetchEvents(ctx, _teams, range) {
    const out: SportEvent[] = [];
    const today = startOfDay(new Date());
    for (const t of TEAMS) {
      let n = 0;
      for (let d = -7; d <= 45; d++) {
        const day = addDays(today, d);
        for (const [dow, h, m, dur, kind] of t.slots) {
          if (day.getDay() !== dow) continue;
          const start = new Date(day); start.setHours(h, m);
          if (start < range.from || start > range.to) continue;
          const opp = t.opponents[n++ % t.opponents.length];
          const away = n % 2 === 0;
          const id = `${ctx.account.id}:${t.key}:${start.getTime()}`;
          out.push({
            id, accountId: ctx.account.id, teamId: teamId(ctx, t.key), provider: t.source, remoteId: id,
            kind,
            title: kind === 'game' ? `${away ? '@' : 'vs'} ${opp}` : 'Practice',
            opponent: kind === 'game' ? opp : undefined,
            homeAway: kind === 'game' ? (away ? 'away' : 'home') : undefined,
            start: start.toISOString(), end: addMinutes(start, dur).toISOString(),
            location: kind === 'game' && away ? `${opp} Home Field` : t.field,
            arriveMinutesEarly: kind === 'game' ? 30 : 10,
            notes: kind === 'game' ? 'Full uniform. Bring water and a snack.' : undefined,
            rsvp: rsvps.get(id) ?? (d < 3 ? 'yes' : 'none'),
            canRsvp: true,
          });
        }
      }
    }
    return out;
  },

  async fetchThreads(ctx) {
    seedMessages(ctx);
    return THREADS.map<ChatThread>((t) => {
      const id = `${ctx.account.id}:${t.teamKey}:${t.key}`;
      const list = messages.get(id) ?? [];
      const last = list[list.length - 1];
      const seen = lastSeenByThread.get(id) ?? 0;
      const source = TEAMS.find((x) => x.key === t.teamKey)!.source;
      return {
        id, accountId: ctx.account.id, teamId: teamId(ctx, t.teamKey), provider: source, remoteId: id,
        title: t.title, lastMessage: last, updatedAt: last?.sentAt ?? new Date(0).toISOString(),
        unread: list.filter((m) => !m.mine && new Date(m.sentAt).getTime() > seen).length,
        canSend: true,
      };
    });
  },

  async fetchMessages(ctx, thread) {
    seedMessages(ctx);
    lastSeenByThread.set(thread.id, Date.now());
    return [...(messages.get(thread.id) ?? [])];
  },

  async sendMessage(_ctx, thread, text) {
    await new Promise((r) => setTimeout(r, 300));
    const msg: ChatMessage = { id: uid('m'), threadId: thread.id, author: 'You', text, sentAt: new Date().toISOString(), mine: true };
    messages.set(thread.id, [...(messages.get(thread.id) ?? []), msg]);
    lastSeenByThread.set(thread.id, Date.now());
    return msg;
  },

  async setRsvp(_ctx, event, _team, status) {
    await new Promise((r) => setTimeout(r, 200));
    rsvps.set(event.id, status);
  },
};
