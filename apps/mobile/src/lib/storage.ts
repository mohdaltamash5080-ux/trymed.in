import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Tokens live in the OS keychain/keystore. (The browser build, used only for development previews, falls back to AsyncStorage.) */
const secure = Platform.OS !== 'web';
export const secureGet = (k: string) => (secure ? SecureStore.getItemAsync(k) : AsyncStorage.getItem(k));
export const secureSet = (k: string, v: string) => (secure ? SecureStore.setItemAsync(k, v) : AsyncStorage.setItem(k, v));
export const secureDel = (k: string) => (secure ? SecureStore.deleteItemAsync(k) : AsyncStorage.removeItem(k));
export const plainGet = (k: string) => AsyncStorage.getItem(k);
export const plainSet = (k: string, v: string) => AsyncStorage.setItem(k, v);
export const plainDel = (k: string) => AsyncStorage.removeItem(k);
