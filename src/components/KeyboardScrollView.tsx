import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Dimensions, Keyboard, Platform, ScrollView, TextInput, type ScrollViewProps } from 'react-native';

/**
 * A ScrollView whose focused text box stays above the keyboard on Android, where apps are drawn
 * edge to edge and the window no longer shrinks for the keyboard: it adds room at the bottom and
 * scrolls the focused box into view. On iOS it uses the built-in keyboard insets.
 */
export function KeyboardScrollView({ contentContainerStyle, children, ...rest }: ScrollViewProps) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const [kb, setKb] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      setKb(Math.max(e.endCoordinates.height, Dimensions.get('screen').height - e.endCoordinates.screenY));
      const keyboardTop = e.endCoordinates.screenY;
      // Let the extra room lay out, then bring the focused box above the keyboard.
      setTimeout(() => {
        const input = TextInput.State.currentlyFocusedInput?.() as unknown as
          { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;
        input?.measureInWindow?.((_x, y, _w, h) => {
          const over = y + Math.min(h, 160) + 16 - keyboardTop;
          if (over > 0) ref.current?.scrollTo({ y: offset.current + over, animated: true });
        });
      }, 60);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKb(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  return (
    <ScrollView
      ref={ref}
      {...rest}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps={rest.keyboardShouldPersistTaps ?? 'handled'}
      scrollEventThrottle={16}
      onScroll={(e) => { offset.current = e.nativeEvent.contentOffset.y; rest.onScroll?.(e); }}
      contentContainerStyle={[contentContainerStyle, kb ? { paddingBottom: kb + 24 } : null]}
    >
      {children}
    </ScrollView>
  );
}
