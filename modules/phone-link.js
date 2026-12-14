// Server-only (plain CommonJS, like totp.js): the address a phone should open for "Add photos from phone".
// A QR code for localhost would point the phone at itself, so a loopback host is swapped for this
// computer's address on the local network, keeping the port.
const os = require('os');

const LOOPBACK = /^(localhost|127(?:\.\d+){3}|\[?::1\]?|0\.0\.0\.0)$/i;
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

function isLoopback(host) { return LOOPBACK.test(String(host || '').trim()); }

// The first IPv4 address on a real network card, private (home/office network) ones first.
function lanAddress(interfaces = os.networkInterfaces()) {
  const all = [];
  for (const [name, list] of Object.entries(interfaces || {})) {
    for (const a of list || []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (!v4 || a.internal || /^169\.254\./.test(a.address)) continue;
      if (/^(docker|br-|veth|virbr|vEthernet|VirtualBox|VMware|utun|tun|tap)/i.test(name)) continue;
      all.push(a.address);
    }
  }
  return all.find(a => PRIVATE.test(a)) || all[0] || '';
}

function splitHost(hostHeader) {
  const h = String(hostHeader || '');
  const m = h.match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/);
  return m ? { name: m[1], port: m[2] || '' } : { name: h, port: '' };
}

// publicUrl: PUBLIC_URL if set. protocol/host: from the request. listenHost: the HOST the server listens on.
function phoneBase({ publicUrl, protocol = 'http', host, listenHost, interfaces } = {}) {
  if (publicUrl) return { base: String(publicUrl).replace(/\/+$/, ''), reachable: true };
  const { name, port } = splitHost(host);
  const loopbackOnly = /^(localhost|127\.|::1$|\[::1\])/i.test(String(listenHost || ''));
  if (!isLoopback(name)) return { base: `${protocol}://${host}`, reachable: !loopbackOnly };
  const ip = lanAddress(interfaces);
  if (!ip) return { base: `${protocol}://${host}`, reachable: false, noNetwork: true };
  return { base: `${protocol}://${ip}${port ? ':' + port : ''}`, reachable: !loopbackOnly, loopbackOnly };
}

module.exports = { phoneBase, lanAddress, isLoopback };
