/**
 * Unified domain model. Every provider (TeamSnap, GameChanger, calendar feeds, demo)
 * is normalised into these shapes so the UI never has to know where data came from.
 */

export type ProviderId = 'teamsnap' | 'gamechanger' | 'ics' | 'demo';

export interface Kid {
  id: string;
  name: string;
  color: string;
}

/** A connected source. One account can expose many teams (TeamSnap) or one team (a calendar feed). */
export interface Account {
  id: string;
  provider: ProviderId;
  label: string;
  createdAt: string;
  /** Non-secret settings, e.g. a calendar feed URL or team name. Tokens live in secure storage. */
  config: Record<string, string>;
  /** Kids to attach every team from this account to (set when connecting). */
  kidIds?: string[];
}

export interface Team {
  /** Globally unique: `${accountId}:${remoteId}` */
  id: string;
  accountId: string;
  provider: ProviderId;
  remoteId: string;
  name: string;
  sport?: string;
  /** A kid's name the provider suggests this team belongs to (roster match / demo data). */
  suggestedKid?: string;
  /** Provider-specific extras, e.g. TeamSnap member id for RSVPs. */
  meta?: Record<string, string>;
}

/** One person on a team's roster. Names, numbers and roles only — no contact details. */
export interface RosterMember {
  id: string;
  name: string;
  firstName?: string;
  jersey?: string;
  position?: string;
  role: 'player' | 'staff';
  /** For staff: "Manager", "Coach", … when the provider says. */
  title?: string;
}

export type EventKind = 'game' | 'practice' | 'event';
export type Rsvp = 'yes' | 'no' | 'maybe' | 'none';

export interface SportEvent {
  id: string;
  accountId: string;
  teamId: string;
  provider: ProviderId;
  remoteId: string;
  title: string;
  kind: EventKind;
  /** ISO-8601 */
  start: string;
  end?: string;
  allDay?: boolean;
  location?: string;
  notes?: string;
  opponent?: string;
  homeAway?: 'home' | 'away';
  arriveMinutesEarly?: number;
  /** Jersey or uniform, when the team app has it. */
  uniform?: string;
  /** Extra location details from the team app (locker room, rink or field number, …). */
  locationDetails?: string;
  rsvp?: Rsvp;
  canRsvp?: boolean;
  meta?: Record<string, string>;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  author: string;
  text: string;
  sentAt: string;
  mine?: boolean;
  /** A photo saved on this phone (file:// URI), from a chat notification. */
  image?: string;
  /**
   * TeamSnap stopped showing the messages themselves: its notification only said this many
   * unread messages. Shown as a notice to read them in TeamSnap, not as a message.
   */
  missed?: number;
  pending?: boolean;
  failed?: boolean;
}

export interface ChatThread {
  id: string;
  accountId: string;
  teamId: string;
  provider: ProviderId;
  remoteId: string;
  title: string;
  lastMessage?: ChatMessage;
  updatedAt: string;
  /** Unread count reported by the provider (local read state is layered on top). */
  unread: number;
  canSend: boolean;
  /** Where to send people when we cannot reply in-app. */
  externalUrl?: string;
  /** Shown instead of the reply box when canSend is false. */
  readOnlyNote?: string;
}

export const PROVIDER_LABEL: Record<ProviderId, string> = {
  teamsnap: 'TeamSnap',
  gamechanger: 'GameChanger',
  ics: 'Calendar',
  demo: 'Demo',
};
