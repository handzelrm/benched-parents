import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { dayLabel, timeLabel } from '../lib/dates';
import { upcomingItems, type WidgetItem } from './widgetData';

const BG = '#14181F';
const SUB = '#AAB2BF';

/** Home-screen widget: the next event (kid, team, time, rink, leave by, driver) and the one after. */
export function UpNextWidget({ items, now = new Date() }: { items: WidgetItem[]; now?: Date }) {
  const [next, then] = upcomingItems(items, now);
  if (!next) {
    return (
      <FlexWidget clickAction="OPEN_APP" style={{ height: 'match_parent', width: 'match_parent', backgroundColor: BG, borderRadius: 18, padding: 14, justifyContent: 'center' }}>
        <TextWidget text="SIDELINE" style={{ fontSize: 11, color: SUB, fontWeight: '700' }} />
        <TextWidget text="Nothing coming up" style={{ fontSize: 16, color: '#FFFFFF', fontWeight: '700' }} />
        <TextWidget text="Open Benched Parents to refresh" style={{ fontSize: 12, color: SUB }} />
      </FlexWidget>
    );
  }
  return (
    <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: `sideline://event/${encodeURIComponent(next.id)}` }}
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: BG, borderRadius: 18, padding: 14, flexDirection: 'column' }}>
      <TextWidget text={`UP NEXT${next.kids ? ` · ${next.kids.toUpperCase()}` : ''}`} style={{ fontSize: 11, color: SUB, fontWeight: '700' }} maxLines={1} />
      <TextWidget text={`${next.team ? `${next.team} · ` : ''}${next.title}`} style={{ fontSize: 16, color: '#FFFFFF', fontWeight: '700' }} maxLines={1} truncate="END" />
      <TextWidget text={`${dayLabel(next.start, now)} ${timeLabel(next.start)}${next.where ? ` · ${next.where}` : ''}`} style={{ fontSize: 13, color: SUB }} maxLines={1} truncate="END" />
      {(next.leaveBy || next.driver) ? (
        <TextWidget text={[next.leaveBy ? `Leave by ${timeLabel(next.leaveBy)}` : '', next.driver ? `${next.driver} driving` : ''].filter(Boolean).join(' · ')}
          style={{ fontSize: 13, color: '#FFFFFF', fontWeight: '700' }} maxLines={1} />
      ) : null}
      {then ? (
        <TextWidget text={`Then: ${then.kids ? `${then.kids} · ` : ''}${then.title} · ${dayLabel(then.start, now)} ${timeLabel(then.start)}`}
          style={{ fontSize: 12, color: SUB, marginTop: 6 }} maxLines={1} truncate="END" />
      ) : null}
    </FlexWidget>
  );
}
