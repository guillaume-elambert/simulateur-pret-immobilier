// Sign a short-lived EdDSA JWT for the local test sqld (throwaway key pair). Prints the token.
import { readFileSync } from 'node:fs';
import { createPrivateKey, sign } from 'node:crypto';
const b64u = (b) => Buffer.from(b).toString('base64url');
const key = createPrivateKey(readFileSync(process.argv[2]));
const access = process.argv[3] ?? 'rw'; // 'rw' or 'ro'
const header = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
const payload = b64u(JSON.stringify({ a: access, exp: Math.floor(Date.now() / 1000) + 3600 }));
const sig = sign(null, Buffer.from(`${header}.${payload}`), key);
process.stdout.write(`${header}.${payload}.${b64u(sig)}`);
