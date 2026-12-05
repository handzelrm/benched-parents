import type { Account, ChatMessage, ChatThread, Rsvp, SportEvent, Team, RosterMember } from '../domain/types';

export interface ProviderContext {
  account: Account;
  /** Tokens etc. loaded from secure storage. */
  secrets: Record<string, string>;
}

export interface DateRange {
  from: Date;
  to: Date;
}

export interface Capabilities {
  schedule: boolean;
  chatRead: boolean;
  chatSend: boolean;
  rsvp: boolean;
}

/**
 * Every integration implements this. Add a new sports app by writing one adapter
 * and registering it in providers/index.ts — no UI changes needed.
 */
export interface ProviderAdapter {
  capabilities: Capabilities;
  fetchTeams(ctx: ProviderContext): Promise<Team[]>;
  fetchEvents(ctx: ProviderContext, teams: Team[], range: DateRange): Promise<SportEvent[]>;
  fetchThreads?(ctx: ProviderContext, teams: Team[]): Promise<ChatThread[]>;
  /** [opts.markRead] (default true) also marks them read in the provider when it supports that. */
  fetchMessages?(ctx: ProviderContext, thread: ChatThread, opts?: { markRead?: boolean }): Promise<ChatMessage[]>;
  sendMessage?(ctx: ProviderContext, thread: ChatThread, text: string): Promise<ChatMessage>;
  /** Start a new conversation on a team (e.g. a TeamSnap Message board topic) with a first message. */
  createThread?(ctx: ProviderContext, team: Team, title: string, text: string): Promise<ChatThread>;
  /** The team's roster (players and staff). */
  fetchRoster?(ctx: ProviderContext, team: Team): Promise<RosterMember[]>;
  setRsvp?(ctx: ProviderContext, event: SportEvent, team: Team | undefined, status: Rsvp): Promise<void>;
}

export class ProviderError extends Error {
  constructor(message: string, readonly needsReauth = false) {
    super(message);
  }
}
