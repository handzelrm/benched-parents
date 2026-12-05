import { ageGroup, divisionLinks, findGameSheet, linksFromPage, mergeLinks, parseDivisions, searchDivisions } from '../lib/leagueLookup';

const loc = (slug: string) => `<url><loc>https://www.pahockey.com/page/show/${slug}</loc></url>`;
const SITEMAP = `<urlset>${[
  '9203066-division-standings', '9256457-preseason-standings', '4167067-home',
  '9290862-10u-a3-standings', '9290863-10u-a3-player-statistics', '9290864-10u-a3-goalie-statistics',
  '9290838-10u-aa-standings', '9290847-10u-a1-standings', '9681654-10u-b2-standings',
  '9250774-pahl-18u-aa-player-statistics', '9267306-12u-a3-standings',
].map(loc).join('')}</urlset>`;

const PAGE = `<title>10U A3 Player Statistics | PA Hockey</title><iframe src="https://gamesheetstats.com/seasons/15887/players?configuration%5Bprimary-colour%5D=CF1F2E&amp;filter%5Btype%5D=regular_season&amp;configuration%5Bcompact-view%5D=true&amp;filter%5Bdivision%5D=86182"></iframe>`;

describe('league lookup', () => {
  it('reads divisions from the sitemap, ordered by age and level', () => {
    const d = parseDivisions(SITEMAP);
    expect(d.map((x) => x.name)).toEqual(['10U AA', '10U A1', '10U A3', '10U B2', '12U A3', '18U AA']);
    const a3 = d.find((x) => x.slug === '10u-a3')!;
    expect(a3.age).toBe('10U');
    expect(Object.keys(a3.pages).sort()).toEqual(['goalies', 'players', 'standings']);
  });

  it('finds the age group in team names', () => {
    expect(ageGroup('NH10U-2')).toBe('10U');
    expect(ageGroup('Northtown Hawks 12U')).toBe('12U');
    expect(ageGroup('Squirt A Penguins')).toBe('10U');
    expect(ageGroup('Varsity')).toBeUndefined();
  });

  it('searches divisions, team age first', () => {
    const d = parseDivisions(SITEMAP);
    expect(searchDivisions(d, '10u a3').map((x) => x.name)).toEqual(['10U A3']);
    expect(searchDivisions(d, '10 U A3').map((x) => x.name)).toEqual(['10U A3']);
    expect(searchDivisions(d, 'a3', '12U').map((x) => x.name)).toEqual(['12U A3', '10U A3']);
    expect(searchDivisions(d, '', '10U')[0].age).toBe('10U');
  });

  it('reads the GameSheet season and division from a league page', () => {
    const gs = findGameSheet(PAGE)!;
    expect(gs.season).toBe('15887');
    expect(gs.division).toBe('86182');
    const links = divisionLinks('PA Hockey 10U A3', gs);
    expect(links.map((l) => l.label)).toEqual([
      'PA Hockey 10U A3 · Standings', 'PA Hockey 10U A3 · Player stats', 'PA Hockey 10U A3 · Goalie stats', 'PA Hockey 10U A3 · Scores & schedule',
    ]);
    expect(links[0].url).toBe('https://gamesheetstats.com/seasons/15887/standings?filter%5Btype%5D=regular_season&filter%5Bdivision%5D=86182');
    expect(links.every((l) => !l.url.includes('colour') && !l.url.includes('compact'))).toBe(true);
  });

  it('falls back to the league pages without GameSheet', () => {
    expect(findGameSheet('<p>no stats here</p>')).toBeUndefined();
    expect(divisionLinks('X', undefined, { standings: 'https://a/s' })).toEqual([{ label: 'X · Standings', url: 'https://a/s' }]);
  });

  it('reads a pasted short link like pahockey.com/stats10a3', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, text: () => Promise.resolve(PAGE) });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const links = await linksFromPage('https://pahockey.com/stats10a3', 'pahockey.com');
    expect(links[1]).toEqual({ label: 'PA Hockey 10U A3 · Player stats', url: expect.stringContaining('/seasons/15887/players?') });
  });

  it('merges without duplicates', () => {
    const a = { label: 'A', url: 'https://a' };
    expect(mergeLinks([a], [a, { label: 'B', url: 'https://b' }]).map((l) => l.label)).toEqual(['A', 'B']);
  });
});
