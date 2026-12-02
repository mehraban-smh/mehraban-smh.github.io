/* HomePulse on CampusPress: the key that locks the reminder details the app leaves on the site.
 *
 * The sender's private key is derived from the VAPID private key (the GitHub secret VAPID_PRIVATE_KEY), so no other
 * secret is needed: HKDF-SHA256 over the 32 VAPID key bytes, salt "homepulse", info "homepulse reminder key v1",
 * taken as a P-256 private key (a counter is added to info in the practically impossible case that the result is not
 * a valid key). The app gets only the public key; it locks each record with ECDH (a fresh key per record) and AES-GCM.
 *
 *   node remkey.js <file with the VAPID private key>   prints the reminder PUBLIC key (base64url, 65 bytes raw)
 * Used by cp-send.js too (require('./remkey').privateFromVapid / open). */
const crypto = require('crypto');

const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const ORDER = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');

function privateFromVapid(vapidPrivateB64u) {
  const ikm = unb64u(String(vapidPrivateB64u).trim());
  if (ikm.length !== 32) throw new Error('the VAPID private key should be 32 bytes');
  for (let i = 0; i < 16; i++) {
    const k = Buffer.from(crypto.hkdfSync('sha256', ikm, Buffer.from('homepulse'), Buffer.from('homepulse reminder key v1' + (i ? ' ' + i : '')), 32));
    const n = BigInt('0x' + k.toString('hex'));
    if (n > 0n && n < ORDER) {
      const ecdh = crypto.createECDH('prime256v1');
      ecdh.setPrivateKey(k);
      return ecdh;
    }
  }
  throw new Error('no valid key');
}

/* opens one record: "r1." + base64url(ephemeral public key (65) | iv (12) | AES-GCM ciphertext with its 16-byte tag) */
function open(ecdh, sealed) {
  const m = /^r1\.([A-Za-z0-9_-]+)$/.exec(String(sealed || '').trim());
  if (!m) return null;
  const all = unb64u(m[1]);
  if (all.length < 65 + 12 + 16 + 1) return null;
  const eph = all.subarray(0, 65), iv = all.subarray(65, 77), body = all.subarray(77, all.length - 16), tag = all.subarray(all.length - 16);
  try {
    const shared = ecdh.computeSecret(eph);
    const key = Buffer.from(crypto.hkdfSync('sha256', shared, eph, Buffer.from('homepulse-reminder-v1'), 32));
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString('utf8'));
  } catch (e) { return null; }
}

module.exports = { privateFromVapid, open, b64u, unb64u };

if (require.main === module) {
  const fs = require('fs');
  const ecdh = privateFromVapid(fs.readFileSync(process.argv[2], 'utf8'));
  console.log(b64u(ecdh.getPublicKey()));
}
