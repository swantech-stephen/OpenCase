// SuperSuit's own certificate for the phone link, so a phone on the same Wi-Fi opens Testify over https and can
// install it as an app (phones only install web apps, and open them with no signal, on https). Server-only CommonJS.
//
// On first use it makes a small certificate authority kept in data/phone-cert. Its name constraints let it vouch
// only for private network addresses (10/8, 172.16/12, 192.168/16, 100.64/10, 127/8) and "localhost" / ".local"
// names, never a real website, so the one-time step of trusting it on a phone can't be used to fake another site.
// The key never leaves this computer. The server certificate is re-issued from it whenever the addresses change.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const forge = require('node-forge');

const { asn1, pki } = forge;
const CA_YEARS = 10;
const LEAF_DAYS = 397;            // under the 398 days browsers accept for a server certificate
const PRIVATE_RANGES = [
  ['10.0.0.0', '255.0.0.0'], ['172.16.0.0', '255.240.0.0'], ['192.168.0.0', '255.255.0.0'],
  ['100.64.0.0', '255.192.0.0'], ['127.0.0.0', '255.0.0.0']
];
const NAMES = ['localhost', 'local'];   // dNSName subtrees: localhost and anything.local

const ipBytes = ip => String(ip).split('.').map(n => Number(n));
const ipString = bytes => String.fromCharCode(...bytes);
const isIPv4 = ip => /^\d{1,3}(\.\d{1,3}){3}$/.test(String(ip || '')) && ipBytes(ip).every(n => n <= 255);

/** Whether an IPv4 address is one the certificate authority may vouch for */
function isPrivate(ip) {
  if (!isIPv4(ip)) return false;
  const a = ipBytes(ip);
  return PRIVATE_RANGES.some(([base, mask]) => {
    const b = ipBytes(base), m = ipBytes(mask);
    return a.every((n, i) => (n & m[i]) === b[i]);
  });
}

// NameConstraints (RFC 5280 4.2.1.10): permitted iPAddress (address + mask) and dNSName subtrees
function nameConstraintsDer() {
  const subtree = generalName => asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [generalName]);
  const ipName = ([base, mask]) => asn1.create(asn1.Class.CONTEXT_SPECIFIC, 7, false, ipString([...ipBytes(base), ...ipBytes(mask)]));
  const dnsName = name => asn1.create(asn1.Class.CONTEXT_SPECIFIC, 2, false, name);
  const permitted = asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [
    ...PRIVATE_RANGES.map(r => subtree(ipName(r))), ...NAMES.map(n => subtree(dnsName(n)))]);
  return asn1.toDer(asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [permitted])).getBytes();
}

/**
 * A certificate's serial number: 16 random bytes as a positive whole number written the short way, which is the
 * only way it may be written. The first byte is 01 to 7f. (It used to be a fixed 00 and then 15 random bytes; when
 * those began 00 and then a small byte, about once in 500, the number had a zero too many in front, and the
 * certificate was refused as "illegal padding" by the phone link's https and by Let my phone connect.)
 */
function serial(random = crypto.randomBytes) {
  const bytes = Buffer.from(random(16));
  bytes[0] = (bytes[0] & 0x7f) || 0x01;
  return bytes.toString('hex');
}

/** Whether this computer's own https will take the certificate: one written wrongly is refused here, not later */
function usable(pem) {
  try { return Boolean(new crypto.X509Certificate(pem)); } catch { return false; }
}

function makeCa({ now = new Date() } = {}) {
  const keys = pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const cert = pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = serial();
  cert.validity.notBefore = new Date(now.getTime() - 60 * 60 * 1000);
  cert.validity.notAfter = new Date(now.getTime() + CA_YEARS * 365 * 24 * 60 * 60 * 1000);
  const attrs = [{ name: 'commonName', value: `SuperSuit phone link (${crypto.randomBytes(3).toString('hex')})` }, { name: 'organizationName', value: 'SuperSuit on this computer' }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: true, pathLenConstraint: 0, critical: true },
    { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
    { name: 'subjectKeyIdentifier' },
    { id: '2.5.29.30', critical: true, value: nameConstraintsDer() }
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { cert, key: keys.privateKey };
}

/** The server certificate for these IP addresses (only private ones are used) and localhost */
function makeLeaf(ca, ips = [], { now = new Date() } = {}) {
  const keys = pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const cert = pki.createCertificate();
  const addresses = [...new Set(['127.0.0.1', ...ips.filter(isPrivate)])];
  cert.publicKey = keys.publicKey;
  cert.serialNumber = serial();
  cert.validity.notBefore = new Date(now.getTime() - 60 * 60 * 1000);
  cert.validity.notAfter = new Date(now.getTime() + LEAF_DAYS * 24 * 60 * 60 * 1000);
  cert.setSubject([{ name: 'commonName', value: addresses[addresses.length - 1] }]);
  cert.setIssuer(ca.cert.subject.attributes);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true },
    { name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, ...addresses.map(ip => ({ type: 7, ip }))] },
    { name: 'authorityKeyIdentifier', keyIdentifier: ca.cert.generateSubjectKeyIdentifier().getBytes() }
  ]);
  cert.sign(ca.key, forge.md.sha256.create());
  return { cert: pki.certificateToPem(cert), key: pki.privateKeyToPem(keys.privateKey), addresses };
}

/** SHA-256 fingerprint of a certificate, as the phone shows it (AB:CD:…) */
function fingerprint(cert) {
  const der = asn1.toDer(pki.certificateToAsn1(cert)).getBytes();
  return crypto.createHash('sha256').update(Buffer.from(der, 'binary')).digest('hex').toUpperCase().match(/../g).join(':');
}

/**
 * Loads the certificate authority from `dir`, making it the first time. Returns
 * { pem, der (Buffer, for the phone to download), fingerprint, name, leaf(ips) → { cert, key, addresses } }.
 */
function load(dir, opts = {}) {
  const keyFile = path.join(dir, 'ca-key.pem');
  const certFile = path.join(dir, 'ca.pem');
  let ca = null;
  try {
    ca = { cert: pki.certificateFromPem(fs.readFileSync(certFile, 'utf8')), key: pki.privateKeyFromPem(fs.readFileSync(keyFile, 'utf8')) };
    if (ca.cert.validity.notAfter < new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)) ca = null;   // about to expire: make a new one
    // One made before serial() was fixed can be unreadable to https: replace it (the phone trusts the new one afresh)
    else if (!usable(fs.readFileSync(certFile, 'utf8'))) ca = null;
  } catch { ca = null; }
  if (!ca) {
    ca = makeCa(opts);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(keyFile, pki.privateKeyToPem(ca.key), { mode: 0o600 });
    fs.writeFileSync(certFile, pki.certificateToPem(ca.cert));
  }
  const der = Buffer.from(asn1.toDer(pki.certificateToAsn1(ca.cert)).getBytes(), 'binary');
  return {
    pem: pki.certificateToPem(ca.cert), der, fingerprint: fingerprint(ca.cert),
    name: ca.cert.subject.getField('CN').value,
    leaf: (ips, o) => makeLeaf(ca, ips, o)
  };
}

module.exports = { load, makeCa, makeLeaf, isPrivate, fingerprint, nameConstraintsDer, serial, usable, PRIVATE_RANGES };
