import 'fake-indexeddb/auto';
import { LocalAdapter } from './local';
import { defineContract } from './contract';

// A different IndexedDB per adapter would not share data: "same store" tests open the same name.
let n = 0;
const shared = `contract-shared-${Date.now()}`;
defineContract(
  'local',
  async () => new LocalAdapter(shared),
  async () => new LocalAdapter(`contract-fresh-${(n += 1)}`),
);
