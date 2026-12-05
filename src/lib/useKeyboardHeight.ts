import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';

/**
 * Height of the on-screen keyboard on Android (0 when hidden). Android draws apps edge to edge now,
 * so the window no longer shrinks for the keyboard; screens with text boxes make room themselves.
 * Always 0 on iOS, where KeyboardAvoidingView handles it.
 */
export function useKeyboardHeight(): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    // Space the keyboard takes from the bottom of the screen: from its top edge down, which also
    // covers the keyboard's toolbar and the gesture bar that its reported height can leave out.
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const fromTop = Dimensions.get('screen').height - e.endCoordinates.screenY;
      setH(Math.max(e.endCoordinates.height, fromTop));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setH(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return h;
}
