import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CarpoolBoardLink } from '../../components/CarpoolCard';
import { KeyboardScrollView } from '../../components/KeyboardScrollView';
import { ReportSheet, type ReportTarget } from '../../components/ReportSheet';
import { TeamMediaCard } from '../../components/TeamMediaCard';
import { FamilyLines, TeamFamiliesCard, useTeamFamilies } from '../../components/TeamFamilies';
import { useAuth } from '../../store/AuthContext';
import { linkIsFor, type FamilyProfile } from '../../lib/familyProfile';
import { Button, Card, KidNames, SourceTag } from '../../components/ui';
import { PROVIDER_LABEL, type RosterMember } from '../../domain/types';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as WebBrowser from 'expo-web-browser';
import { importStats, missingNote, statLine } from '../../lib/statsImport';
import { exportPage, isGameSheetTeamPage, setImportTarget, standingsPage, teamPage, withTeamPage } from '../../lib/statsInbox';
import {
  ageGroup, LEAGUES, linksForDivision, linksFromPage, loadDivisions, mergeLinks, searchDivisions, type Division,
} from '../../lib/leagueLookup';
import { labelFor, normalizeUrl, playerStatsKey, type StatsLink } from '../../lib/statsLinks';
import { useKeyboardHeight } from '../../lib/useKeyboardHeight';
import { useData } from '../../store/DataContext';
import { C } from '../../theme';

/** A team's roster (from TeamSnap) and links to its hockey stats. */
export default function TeamScreen() {
  const { id: raw } = useLocalSearchParams<{ id: string }>();
  const teamId = decodeURIComponent(raw);
  const d = useData();
  const team = d.teamById.get(teamId);
  const kids = team ? d.kidsForTeam(teamId) : [];
  const roster = d.rosters[teamId];
  const hasRoster = d.canLoadRoster(teamId);
  const [editing, setEditing] = useState<RosterMember | null>(null);
  const [adding, setAdding] = useState(false);
  const [finding, setFinding] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => { if (hasRoster) d.loadRoster(teamId); }, [teamId, hasRoster]); // eslint-disable-line react-hooks/exhaustive-deps
  const teamKey = d.teamKeyOf(teamId);
  const fams = useTeamFamilies(teamKey);
  const auth = useAuth();
  const [reporting, setReporting] = useState<ReportTarget>();
  const myFamily = new Set([auth.session?.user.id, ...(d.family?.members ?? []).map((m) => m.userId)]);
  const reportFor = (f: FamilyProfile) => (myFamily.has(f.owner) ? undefined : (t: ReportTarget) => { setEditing(null); setReporting(t); });

  if (!team) return <Text style={{ padding: 20 }}>This team is no longer connected.</Text>;

  const links = d.statsLinks[teamId] ?? [];
  const players = roster?.members.filter((m) => m.role === 'player') ?? [];
  const staff = roster?.members.filter((m) => m.role === 'staff') ?? [];
  const kidNames = new Set(kids.map((k) => k.name.trim().toLowerCase()));
  const teamStats = d.teamStats[teamId];
  const familiesOf = (m: RosterMember) => fams.profiles.filter((f) => f.players.some((l) => l.teamKey === teamKey && linkIsFor(l, m)));
  const isOurs = (m: RosterMember) => !!m.firstName && kidNames.has(m.firstName.trim().toLowerCase());
  const open = (url: string) =>
    WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url)).catch(() => Alert.alert("Couldn't open that link", url));

  /** The team's own GameSheet page (every player who has played) beats the league page (only players with points). */
  const playersPage = teamPage(links)?.url ?? exportPage(links, 'players');
  /** Opens GameSheet's stats page; the export the parent opens with Benched Parents lands on this team. */
  const getStats = async (url = playersPage) => {
    if (!url) return;
    await setImportTarget(teamId);
    open(url);
  };
  const explainAndGet = (url: string) => Alert.alert('Get the latest stats', teamPage(links)
    ? "Your team's GameSheet page opens. Tap Export under Player stats, then open the downloaded file with Benched Parents — the stats go straight onto this roster."
    : 'GameSheet opens. Tap Export, then open the downloaded file with Benched Parents. Tip: pick your team first for stats on every player, not just those with points.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open GameSheet', onPress: () => getStats(url) },
  ]);
  const refreshAll = () => {
    d.loadRoster(teamId, true);
    if (playersPage) explainAndGet(playersPage);
  };

  const importFile = async () => {
    if (!roster?.members.length) return;
    setImporting(true);
    try {
      const pick = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'text/tab-separated-values', 'application/vnd.ms-excel', 'application/octet-stream'],
        copyToCacheDirectory: true,
      });
      if (pick.canceled || !pick.assets?.[0]) return;
      const text = await new File(pick.assets[0].uri).text();
      const r = importStats(text, roster.members, teamStats);
      d.setTeamStats(teamId, r.stats);
      const what = r.kind === 'goalie' ? 'goalie' : 'player';
      const note = missingNote(r);
      const missing = note ? `\n\n${note}` : '';
      Alert.alert(`Imported ${what} stats`, `${r.matched} ${what}${r.matched === 1 ? '' : 's'} matched${r.fileTeam ? ` on ${r.fileTeam}` : ''}.${missing}`);
    } catch (e) {
      Alert.alert("Couldn't import those stats", e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  };

  return (
    <KeyboardScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
      <Stack.Screen options={{ title: team.name }} />
      <Card>
        <Text style={s.title}>{team.name}</Text>
        <View style={s.inline}>
          <KidNames kids={kids} />
          <SourceTag source={team.provider} long />
          {team.sport && <Text style={s.meta}>{team.sport}</Text>}
        </View>
        {!!d.teamKeyOf(team.id) && <CarpoolBoardLink title="Carpool board" sub="Rides and open seats for this team" params={{ team: team.id }} />}
      </Card>

      <Card>
        <View style={s.inline}>
          <Ionicons name="stats-chart-outline" size={18} color={C.text} />
          <Text style={[s.h, { flex: 1 }]}>Stats</Text>
        </View>
        {links.map((l, i) => (
          <Pressable key={l.url + i} onPress={() => open(l.url)} style={s.linkRow} accessibilityRole="link"
            onLongPress={() => Alert.alert(`Remove ${l.label}?`, l.url, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Remove', style: 'destructive', onPress: () => d.setStatsLinks(teamId, links.filter((_, j) => j !== i)) },
            ])}>
            <View style={{ flex: 1 }}>
              <Text style={s.linkLabel}>{l.label}</Text>
              <Text style={s.meta} numberOfLines={1}>{l.url}</Text>
            </View>
            <Ionicons name="open-outline" size={18} color={C.accent} />
          </Pressable>
        ))}
        {!finding && !adding && standingsPage(links) && !teamPage(links) && (
          <PickTeam standings={standingsPage(links)!} open={open}
            defaultName={teamStats?.fileTeam ?? team.name}
            onSave={(url, name) => { d.setStatsLinks(teamId, withTeamPage(links, url, name)); explainAndGet(url); }} />
        )}
        {!links.length && !adding && !finding && (
          <Text style={s.meta}>Find your team's league division for standings and player stats, or add any stats page.</Text>
        )}
        {finding && (
          <FindStats teamName={team.name} onCancel={() => setFinding(false)}
            onFound={(found) => {
              d.setStatsLinks(teamId, mergeLinks(links, found));
              setFinding(false);
              const standings = standingsPage(found);
              if (standings && !teamPage(links)) {
                Alert.alert('Now pick your team', 'The standings open. Tap your team, then ⋮ → Share → Copy link, and paste it under Pick your team. Its page has stats for every player.', [
                  { text: 'Later', style: 'cancel' },
                  { text: 'Open standings', onPress: () => open(standings) },
                ]);
              }
            }} />
        )}
        {adding && (
          <AddLink onCancel={() => setAdding(false)} onSave={(l) => { d.setStatsLinks(teamId, [...links, l]); setAdding(false); }} />
        )}
        {!adding && !finding && (
          <View style={{ flexDirection: 'row', gap: 18, flexWrap: 'wrap' }}>
            <Pressable onPress={() => setFinding(true)} style={s.inline} accessibilityRole="button">
              <Ionicons name="search" size={18} color={C.accent} />
              <Text style={s.action}>Find team stats</Text>
            </Pressable>
            <Pressable onPress={() => setAdding(true)} style={s.inline} accessibilityRole="button">
              <Ionicons name="add-circle-outline" size={18} color={C.accent} />
              <Text style={s.action}>Add a link</Text>
            </Pressable>
          </View>
        )}
        {links.length > 0 && <Text style={s.hintSmall}>Press and hold a link to remove it.</Text>}
      </Card>

      <Card>
        <View style={s.inline}>
          <Ionicons name="people-outline" size={18} color={C.text} />
          <Text style={[s.h, { flex: 1 }]}>Roster</Text>
          {hasRoster && (
            <Pressable onPress={refreshAll} hitSlop={8} accessibilityLabel={playersPage ? 'Reload roster and stats' : 'Reload roster'}>
              <Ionicons name="refresh" size={18} color={C.accent} />
            </Pressable>
          )}
        </View>
        {!hasRoster && (
          <Text style={s.meta}>
            {team.provider === 'gamechanger'
              ? "GameChanger doesn't share rosters with other apps; see the roster in GameChanger. You can still add stats links."
              : `Rosters come from TeamSnap sign-in. This ${PROVIDER_LABEL[team.provider]} team is added by calendar link, which has no roster.`}
          </Text>
        )}
        {hasRoster && !roster && <ActivityIndicator style={{ padding: 12 }} />}
        {!!roster?.error && <Text style={{ color: C.danger }}>{roster.error}</Text>}
        {roster && !roster.error && !roster.members.length && <Text style={s.meta}>No one on this roster yet.</Text>}
        {players.length > 0 && (
          <View style={s.importBox}>
            {teamStats ? (
              <Text style={s.meta}>
                Stats from {new Date(teamStats.importedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                {teamStats.fileTeam ? ` for ${teamStats.fileTeam}` : ''}. Tap refresh or Update stats for the latest.
              </Text>
            ) : (
              <Text style={s.meta}>
                {playersPage
                  ? 'Show goals, assists and points here: tap Get stats, then Export on GameSheet and open the file with Benched Parents.'
                  : 'Show goals, assists and points here: use Find team stats above, or import a stats export from GameSheet.'}
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 18, flexWrap: 'wrap' }}>
              {playersPage && (
                <Pressable onPress={() => getStats()} style={s.inline} accessibilityRole="button">
                  <Ionicons name="cloud-download-outline" size={18} color={C.accent} />
                  <Text style={s.action}>{teamStats ? 'Update stats' : 'Get stats'}</Text>
                </Pressable>
              )}
              <Pressable onPress={importFile} disabled={importing} style={s.inline} accessibilityRole="button">
                {importing ? <ActivityIndicator size="small" /> : <Ionicons name="document-attach-outline" size={18} color={C.accent} />}
                <Text style={s.action}>{playersPage ? 'Import file' : 'Import stats file'}</Text>
              </Pressable>
              {teamStats && (
                <Pressable style={s.inline} accessibilityRole="button" onPress={() => Alert.alert('Clear imported stats?', 'Your saved links stay.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Clear', style: 'destructive', onPress: () => d.setTeamStats(teamId, undefined) },
                ])}>
                  <Ionicons name="close-circle-outline" size={18} color={C.sub} />
                  <Text style={[s.action, { color: C.sub }]}>Clear</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
        {players.map((m) => (
          <MemberRow key={m.id} m={m} ours={isOurs(m)} families={familiesOf(m)} stats={d.playerStats[playerStatsKey(teamId, m.id)]}
            line={statLine(teamStats?.members[m.id])}
            onOpenStats={open} onPress={() => setEditing(m)} />
        ))}
        {staff.length > 0 && <Text style={s.section}>Coaches & staff</Text>}
        {staff.map((m) => (
          <MemberRow key={m.id} m={m} ours={false} stats={undefined} line={undefined} onOpenStats={open} onPress={() => setEditing(m)} />
        ))}
        {players.length > 0 && <Text style={s.hintSmall}>Tap a player for their family or to add a stats link.</Text>}
      </Card>

      {!!teamKey && <TeamMediaCard teamKey={teamKey} />}

      {!!teamKey && (
        <TeamFamiliesCard teamKey={teamKey} profiles={fams.profiles} error={fams.error} isOnRoster={(l) => players.some((m) => linkIsFor(l, m))} reportFor={reportFor} />
      )}

      <PlayerSheet key={editing?.id ?? 'none'} member={editing} teamId={teamId} families={editing ? familiesOf(editing) : []} reportFor={reportFor} onClose={() => setEditing(null)} />
      <ReportSheet key={reporting?.id ?? 'none'} target={reporting ?? null} onClose={() => setReporting(undefined)}
        onDone={() => { setReporting(undefined); fams.reload(); }} />
    </KeyboardScrollView>
  );
}

function MemberRow({ m, ours, families, stats, line, onPress, onOpenStats }: {
  m: RosterMember; ours: boolean; families?: FamilyProfile[]; stats?: string; line?: string; onPress: () => void; onOpenStats: (url: string) => void;
}) {
  return (
    <Pressable onPress={onPress} style={[s.member, ours && s.ours]} accessibilityRole="button">
      <Text style={s.jersey}>{m.role === 'player' ? (m.jersey ? `#${m.jersey}` : '–') : ''}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[s.name, ours && { fontWeight: '800' }]} numberOfLines={1}>{m.name}</Text>
        {!!(m.role === 'player' ? m.position : m.title) && <Text style={s.meta}>{m.role === 'player' ? m.position : m.title}</Text>}
        {!!line && <Text style={s.statLine}>{line}</Text>}
        {families?.map((f) => <FamilyLines key={f.id} family={f} playerName={m.name} compact />)}
      </View>
      {stats && (
        <Pressable onPress={() => onOpenStats(stats)} hitSlop={8} style={s.statsChip} accessibilityRole="link" accessibilityLabel={`${m.name} stats`}>
          <Text style={s.statsChipText}>Stats</Text>
          <Ionicons name="open-outline" size={13} color={C.accent} />
        </Pressable>
      )}
    </Pressable>
  );
}

/** Add, change or remove one player's stats link. */
function PlayerSheet({ member, teamId, families, reportFor, onClose }: {
  member: RosterMember | null; teamId: string; families: FamilyProfile[]; reportFor: (f: FamilyProfile) => ((t: ReportTarget) => void) | undefined; onClose: () => void;
}) {
  const d = useData();
  const key = member ? playerStatsKey(teamId, member.id) : '';
  const current = member ? d.playerStats[key] : undefined;
  const [text, setText] = useState(current ?? ''); // keyed by player, so it starts fresh for each
  const keyboard = useKeyboardHeight();
  if (!member) return null;
  const url = normalizeUrl(text);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: 18 + keyboard }]}>
        <Text style={s.h}>{member.jersey ? `#${member.jersey} ` : ''}{member.name}</Text>
        {!!(member.position || member.title) && <Text style={s.meta}>{member.position ?? member.title}</Text>}
        {families.map((f) => <FamilyLines key={f.id} family={f} playerName={member.name} onReport={reportFor(f)} />)}
        {member.role === 'player' ? (
          <>
            <Text style={s.label}>Stats link</Text>
            <TextInput value={text} onChangeText={setText} placeholder="Paste the player's stats page (e.g. GameSheet)"
              placeholderTextColor={C.faint} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={s.input} />
            {!!text.trim() && !url && <Text style={{ color: C.danger }}>That doesn't look like a web address.</Text>}
            <View style={{ gap: 8 }}>
              <Button title="Save" disabled={!url || url === current} onPress={() => { d.setPlayerStats(key, url); onClose(); }} />
              {current && <Button title="Open stats" kind="secondary" icon="open-outline" onPress={() => WebBrowser.openBrowserAsync(current).catch(() => Linking.openURL(current))} />}
              {current && <Button title="Remove link" kind="danger" onPress={() => { d.setPlayerStats(key, undefined); onClose(); }} />}
            </View>
          </>
        ) : (
          <Text style={s.meta}>Stats links are for players.</Text>
        )}
        <Pressable onPress={onClose} style={{ alignItems: 'center', padding: 8 }}><Text style={s.action}>Close</Text></Pressable>
      </View>
    </Modal>
  );
}

/**
 * Looks up the team's league division (PA Hockey for now) by name, or reads a pasted league stats
 * page, and returns standings, player and goalie stats links for it.
 */
function FindStats({ teamName, onFound, onCancel }: { teamName: string; onFound: (l: StatsLink[]) => void; onCancel: () => void }) {
  const league = LEAGUES[0];
  const age = ageGroup(teamName);
  const [query, setQuery] = useState(age ?? '');
  const [divisions, setDivisions] = useState<Division[] | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  useEffect(() => {
    let live = true;
    loadDivisions(league).then((d) => live && setDivisions(d)).catch((e) => live && setError(`Couldn't load ${league.short} divisions: ${e.message}`));
    return () => { live = false; };
  }, [league]);

  const pasted = /[./]/.test(query) ? normalizeUrl(query) : undefined;
  const hits = divisions && !pasted ? searchDivisions(divisions, query, age).slice(0, 30) : [];

  const pick = async (key: string, get: () => Promise<StatsLink[]>) => {
    setBusy(key); setError(undefined);
    try {
      const found = await get();
      if (!found.length) throw new Error('No stats pages found there.');
      onFound(found);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>{league.name}</Text>
      <TextInput value={query} onChangeText={setQuery} placeholder="Division, like 10U A3, or paste a stats page link"
        placeholderTextColor={C.faint} autoCapitalize="none" autoCorrect={false} style={s.input} autoFocus />
      <Text style={s.hintSmall}>
        Your division is on the league schedule or from your coach (e.g. 10U A3). A link like pahockey.com/stats10a3 works too.
      </Text>
      {!!error && <Text style={{ color: C.danger }}>{error}</Text>}
      {pasted ? (
        <Button title={busy ? 'Reading that page…' : 'Use this stats page'} disabled={!!busy}
          onPress={() => pick('url', () => linksFromPage(pasted, labelFor(pasted)))} />
      ) : !divisions && !error ? (
        <ActivityIndicator style={{ padding: 8 }} />
      ) : (
        <>
          {hits.map((dv) => (
            <Pressable key={dv.slug} disabled={!!busy} onPress={() => pick(dv.slug, () => linksForDivision(league, dv))}
              style={s.linkRow} accessibilityRole="button">
              <View style={{ flex: 1 }}>
                <Text style={s.linkLabel}>{dv.name}</Text>
                <Text style={s.meta}>{[dv.pages.standings && 'standings', dv.pages.players && 'players', dv.pages.goalies && 'goalies'].filter(Boolean).join(' · ')}</Text>
              </View>
              {busy === dv.slug ? <ActivityIndicator /> : <Ionicons name="add-circle-outline" size={20} color={C.accent} />}
            </Pressable>
          ))}
          {divisions && !hits.length && <Text style={s.meta}>No {league.short} division matches “{query}”.</Text>}
        </>
      )}
      <Button title="Cancel" kind="secondary" onPress={onCancel} />
    </View>
  );
}

/**
 * Saves the team's own GameSheet page. Benched Parents can't list a division's teams (that list is only
 * on GameSheet, which doesn't allow apps to read it), so the parent taps their team in the
 * standings, copies the page link and pastes it here.
 */
function PickTeam({ standings, defaultName, open, onSave }: {
  standings: string; defaultName: string; open: (url: string) => void; onSave: (url: string, name: string) => void;
}) {
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const url = normalizeUrl(text);
  const ok = !!url && isGameSheetTeamPage(url);
  return (
    <View style={s.pickBox}>
      <Text style={s.linkLabel}>Pick your team</Text>
      <Text style={s.meta}>
        1. Open the standings and tap your team.{'\n'}2. Tap ⋮ → Share → Copy link.{'\n'}3. Paste it here for a link to your team's own stats.
      </Text>
      <Button title="Open standings" kind="secondary" icon="open-outline" onPress={() => open(standings)} />
      <TextInput value={text} onChangeText={setText} placeholder="Paste your team's GameSheet link"
        placeholderTextColor={C.faint} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={s.input} />
      {!!text.trim() && !ok && (
        <Text style={{ color: C.danger }}>That isn't a GameSheet team page. It should look like gamesheetstats.com/seasons/…/teams/…</Text>
      )}
      {ok && (
        <TextInput value={name} onChangeText={setName} placeholder={`Team name (default: ${defaultName})`}
          placeholderTextColor={C.faint} style={s.input} />
      )}
      <Button title="Save team" disabled={!ok} onPress={() => onSave(url!, name.trim() || defaultName)} />
    </View>
  );
}

function AddLink({ onSave, onCancel }: { onSave: (l: { label: string; url: string }) => void; onCancel: () => void }) {
  const [text, setText] = useState('');
  const [label, setLabel] = useState('');
  const url = normalizeUrl(text);
  return (
    <View style={{ gap: 8 }}>
      <TextInput value={text} onChangeText={setText} placeholder="Paste a stats page link" placeholderTextColor={C.faint}
        autoCapitalize="none" autoCorrect={false} keyboardType="url" style={s.input} autoFocus />
      <TextInput value={label} onChangeText={setLabel} placeholder={url ? `Name (default: ${labelFor(url)})` : 'Name (optional)'}
        placeholderTextColor={C.faint} style={s.input} />
      {!!text.trim() && !url && <Text style={{ color: C.danger }}>That doesn't look like a web address.</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button title="Add" disabled={!url} onPress={() => onSave({ url: url!, label: label.trim() || labelFor(url!) })} /></View>
        <View style={{ flex: 1 }}><Button title="Cancel" kind="secondary" onPress={onCancel} /></View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '800', color: C.text },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  h: { fontSize: 16, fontWeight: '800', color: C.text },
  meta: { fontSize: 13, color: C.sub },
  hintSmall: { fontSize: 12, color: C.faint },
  action: { color: C.accent, fontWeight: '700' },
  section: { fontSize: 12, fontWeight: '800', color: C.sub, letterSpacing: 0.5, marginTop: 8, textTransform: 'uppercase' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  linkLabel: { fontSize: 15, fontWeight: '700', color: C.text },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, borderRadius: 8 },
  ours: { backgroundColor: C.accentSoft },
  jersey: { width: 40, fontSize: 15, fontWeight: '800', color: C.sub, textAlign: 'right' },
  name: { fontSize: 15, color: C.text, fontWeight: '600' },
  pickBox: { gap: 8, marginTop: 4, padding: 12, borderRadius: 12, backgroundColor: C.accentSoft },
  statLine: { fontSize: 13, color: C.text, fontVariant: ['tabular-nums'], marginTop: 1 },
  importBox: { gap: 6, paddingBottom: 10 },
  statsChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: C.accent, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  statsChipText: { color: C.accent, fontWeight: '700', fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: '#0006' },
  sheet: { backgroundColor: C.card, padding: 18, gap: 10, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  label: { fontWeight: '700', color: C.text, marginTop: 4 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, minHeight: 44, fontSize: 16, color: C.text },
});
