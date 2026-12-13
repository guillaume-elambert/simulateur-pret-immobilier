// Throw-away credentials for a TEST `sqld` (ADR-013). Never use them for real data.
//   node scripts/libsql-keys.mjs <directory>
// Writes <directory>/jwt.pub (the Ed25519 public key, for `sqld --auth-jwt-key-file`) and prints, as NAME=value lines,
// a read-write token (LIBSQL_TOKEN) and a read-only one (LIBSQL_TOKEN_RO) signed by the private half, which is thrown
// away with this process. Tokens last 24 hours.
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/libsql-keys.mjs <directory for jwt.pub>');
  process.exit(2);
}
const b64u = (bytes) => Buffer.from(bytes).toString('base64url');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'jwt.pub'), b64u(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)));

const header = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
const now = Math.floor(Date.now() / 1000);
const token = (access) => {
  const body = b64u(JSON.stringify({ a: access, iat: now, exp: now + 24 * 3600 }));
  return `${header}.${body}.${b64u(sign(null, Buffer.from(`${header}.${body}`), privateKey))}`;
};
console.log(`LIBSQL_TOKEN=${token('rw')}`);
console.log(`LIBSQL_TOKEN_RO=${token('ro')}`);
