import type { Kid, SportEvent, Team } from '../domain/types';

export const team = (id: string, name: string, provider: Team['provider'] = 'teamsnap', remoteId = id): Team =>
  ({ id, accountId: 'a1', provider, remoteId, name });

export const kid = (id: string, name: string): Kid => ({ id, name, color: '#000' }) as Kid;

export const event = (id: string, teamId: string, start: string, over: Partial<SportEvent> = {}): SportEvent => ({
  id, accountId: 'a1', teamId, provider: 'teamsnap', remoteId: id, title: 'Game', kind: 'game', start, ...over,
});
