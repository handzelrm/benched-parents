import { File } from 'expo-file-system';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card } from '../components/ui';
import { clearImportTarget, exportPage, getImportTarget, setImportTarget, teamPage } from '../lib/statsInbox';
import { importStats, missingNote, type ImportResult } from '../lib/statsImport';
import { useData } from '../store/DataContext';
import { C } from '../theme';

/**
 * A stats export Android opened with Benched Parents. Imports it into the team that just opened GameSheet's
 * export page, or asks which team it's for.
 */
export default function ImportStatsScreen() {
  const { file } = useLocalSearchParams<{ file: string }>();
  // A second file opened while this screen shows gets a fresh import, not the last one's result.
  return <ImportOne key={file} file={file} />;
}

function ImportOne({ file }: { file: string }) {
  const d = useData();
  const [text, setText] = useState<string>();
  const [teamId, setTeamId] = useState<string>();
  const [asked, setAsked] = useState(false);
  const [result, setResult] = useState<ImportResult>();
  const [error, setError] = useState<string>();
  const done = useRef(false);

  // Read the file and find the team that asked for it.
  useEffect(() => {
    (async () => {
      try {
        const t = await new File(file).text();
        setText(t);
        const target = await getImportTarget();
        if (target) setTeamId(target); else setAsked(true);
      } catch (e) {
        setError(`Couldn't read that file: ${e instanceof Error ? e.message : String(e)}`);
      }
    })();
  }, [file]);

  const roster = teamId ? d.rosters[teamId] : undefined;
  useEffect(() => { if (teamId && d.ready) d.loadRoster(teamId); }, [teamId, d.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Import once the roster is here.
  useEffect(() => {
    if (done.current || !text || !teamId || !roster) return;
    done.current = true;
    // Runs once, when the roster arrives: saves the stats to the store and shows the outcome.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (roster.error && !roster.members.length) { setError(roster.error); return; }
    try {
      const r = importStats(text, roster.members, d.teamStats[teamId]);
      d.setTeamStats(teamId, r.stats);
      setResult(r);
      clearImportTarget();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [text, teamId, roster]); // eslint-disable-line react-hooks/exhaustive-deps

  const team = teamId ? d.teamById.get(teamId) : undefined;
  const links = teamId ? d.statsLinks[teamId] ?? [] : [];
  const ownPage = teamPage(links)?.url;
  // Goalie stats are lower on the team's own page; otherwise on the league goalie page.
  const goaliePage = result?.kind === 'skater' ? ownPage ?? exportPage(links, 'goalies') : undefined;
  const choices = d.teams
    .filter((t) => d.canLoadRoster(t.id))
    .sort((a, b) => Number(!!d.statsLinks[b.id]?.length) - Number(!!d.statsLinks[a.id]?.length) || a.name.localeCompare(b.name));
  const openTeam = () => {
    const href = `/team/${encodeURIComponent(teamId!)}` as const;
    if (router.canGoBack()) { router.replace(href); return; }
    // Opened from cold: put Today underneath so the roster has a way back.
    router.replace('/');
    setTimeout(() => router.push(href), 0);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
      <Stack.Screen options={{ title: 'Import stats' }} />
      {error ? (
        <Card>
          <Text style={s.h}>Couldn't import these stats</Text>
          <Text style={s.body}>{error}</Text>
          {teamId && <Button title="Back to the team" kind="secondary" onPress={openTeam} />}
        </Card>
      ) : result && team ? (
        <Card>
          <Text style={s.h}>{result.kind === 'goalie' ? 'Goalie' : 'Player'} stats updated</Text>
          <Text style={s.body}>
            {team.name}: {result.matched} {result.kind === 'goalie' ? 'goalie' : 'player'}{result.matched === 1 ? '' : 's'} matched
            {result.fileTeam ? ` (${result.fileTeam})` : ''}.
          </Text>
          {result.missing.length > 0 && (
            <Text style={s.meta}>
              {missingNote(result)}
            </Text>
          )}
          <Button title="See the roster" onPress={openTeam} />
          {goaliePage && (
            <Button title="Get goalie stats too" kind="secondary" icon="open-outline" onPress={async () => {
              await setImportTarget(teamId!);
              WebBrowser.openBrowserAsync(goaliePage).catch(() => {});
            }} />
          )}
          {goaliePage && <Text style={s.meta}>
            {ownPage ? 'Scroll down to Goalie stats and tap its Export' : 'On the goalie page tap Export'}, then open the file with Benched Parents.
          </Text>}
        </Card>
      ) : asked && !teamId ? (
        <Card>
          <Text style={s.h}>Which team are these stats for?</Text>
          {choices.map((t) => (
            <Pressable key={t.id} onPress={() => setTeamId(t.id)} style={s.row} accessibilityRole="button">
              <Text style={s.name}>{t.name}</Text>
            </Pressable>
          ))}
          {!choices.length && <Text style={s.meta}>Stats go on TeamSnap rosters; connect TeamSnap first.</Text>}
        </Card>
      ) : (
        <View style={{ padding: 30, alignItems: 'center', gap: 10 }}>
          <ActivityIndicator />
          <Text style={s.meta}>{team ? `Matching stats to the ${team.name} roster…` : 'Reading the stats file…'}</Text>
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  h: { fontSize: 17, fontWeight: '800', color: C.text },
  body: { fontSize: 15, color: C.text },
  meta: { fontSize: 13, color: C.sub },
  row: { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  name: { fontSize: 15, fontWeight: '700', color: C.text },
});
