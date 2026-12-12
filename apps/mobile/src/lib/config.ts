/** Android emulator reaches the host machine at 10.0.2.2; a physical phone needs your computer's LAN IP. Set EXPO_PUBLIC_API_URL. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

/** Socket.IO lives at the host root even when the REST API is under a path such as /api. */
export const SOCKET_URL = (() => { try { return new URL(API_URL).origin; } catch { return API_URL; } })();
