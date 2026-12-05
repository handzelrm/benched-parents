import { guessKids, tokens } from '../lib/kidGuess';
import { kid, team } from './fixtures';

const weights = (name: string) => Object.fromEntries(tokens(name).map((x) => [x.t, x.w]));

describe('tokens', () => {
  it('weights birth years highest, then age groups, then words', () => {
    expect(weights('2016 Hawks 8U')).toEqual({ '2016': 3, '8u': 2, hawks: 1 });
  });
  it('splits glued letters and digits but keeps age groups', () => {
    expect(weights('NH10U-2')).toEqual({ '10u': 2 });
  });
  it('treats U10 the same as 10U', () => {
    expect(weights('U10 Sharks')).toEqual({ '10u': 2, sharks: 1 });
  });
  it('drops colours, sports and filler words', () => {
    expect(weights('8U Blue Smith Hockey Team')).toEqual({ '8u': 2, smith: 1 });
  });
});

describe('guessKids', () => {
  const avery = kid('k1', 'Avery');
  const jonah = kid('k2', 'Jonah');
  const kids = [avery, jonah];
  const teams = [team('t1', '8U BLUE SMITH'), team('t2', 'NH10U-2')];
  const owners: Record<string, typeof kids> = { t1: [jonah], t2: [avery] };
  const kidsFor = (id: string) => owners[id] ?? [];

  it('returns the only kid when there is one', () => {
    expect(guessKids('Anything', [avery], teams, kidsFor)).toEqual(['k1']);
  });
  it('matches a kid named in the team name', () => {
    expect(guessKids("Jonah's Lessons", kids, teams, kidsFor)).toEqual(['k2']);
  });
  it('matches a GameChanger team to the TeamSnap team with the same name', () => {
    expect(guessKids('8U Blue Smith', kids, teams, kidsFor)).toEqual(['k2']);
  });
  it('matches on age group', () => {
    expect(guessKids('10U Thanksgiving', kids, teams, kidsFor)).toEqual(['k1']);
  });
  it('does not guess on a weak match', () => {
    expect(guessKids('Smith Spring', kids, teams, kidsFor)).toEqual([]);
  });
  it('does not guess on a tie', () => {
    const tied = [team('t1', '2016 Hawks'), team('t2', '2016 Eagles')];
    expect(guessKids('2016 Owls', kids, tied, kidsFor)).toEqual([]);
  });
});
