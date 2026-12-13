import 'fake-indexeddb/auto';
import { LocalAdapter } from './local';
import { defineOfflineScenarios } from './offline.contract';

const store = `offline-${Date.now()}`;
defineOfflineScenarios('local', async () => new LocalAdapter(store));
