import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Tokens go to the iOS Keychain / Android Keystore. Web (dev preview only) falls back to AsyncStorage. */
const secureKey = (accountId: string) => `acct_${accountId.replace(/[^A-Za-z0-9._-]/g, '_')}`;

export async function saveSecrets(accountId: string, secrets: Record<string, string>) {
  const v = JSON.stringify(secrets);
  if (Platform.OS === 'web') await AsyncStorage.setItem(secureKey(accountId), v);
  else await SecureStore.setItemAsync(secureKey(accountId), v);
}

export async function loadSecrets(accountId: string): Promise<Record<string, string>> {
  const v = Platform.OS === 'web'
    ? await AsyncStorage.getItem(secureKey(accountId))
    : await SecureStore.getItemAsync(secureKey(accountId));
  return v ? JSON.parse(v) : {};
}

export async function deleteSecrets(accountId: string) {
  if (Platform.OS === 'web') await AsyncStorage.removeItem(secureKey(accountId));
  else await SecureStore.deleteItemAsync(secureKey(accountId));
}

const STATE_KEY = 'sideline:v1';

export async function loadState<T>(): Promise<T | null> {
  const v = await AsyncStorage.getItem(STATE_KEY);
  return v ? (JSON.parse(v) as T) : null;
}

export async function saveState<T>(state: T) {
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
}
