import 'fake-indexeddb/auto';
import { LocalAdapter } from './local';
import { defineModelTest } from './model.contract';

let n = 0;
defineModelTest('local', async () => new LocalAdapter(`model-${Date.now()}-${(n += 1)}`), 80);
