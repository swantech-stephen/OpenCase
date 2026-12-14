// Server-only (plain CommonJS, like totp.js): the address a phone should open for "Add photos from phone".
// A QR code for localhost would point the phone at itself, so a loopback host is swapped for this
// computer's address on the local network, keeping the port.
const os = require('os');

const LOOPBACK = /^(localhost|127(?:\.\d+){3}|\[?::1\]?|0\.0\.0\.0)$/i;
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

function isLoopback(host) { return LOOPBACK.test(String(host || '').trim()); }

// Virtual network cards (VirtualBox, VMware, Hyper-V, WSL, Docker, VPNs) have addresses a phone can't reach.
// They are tried last, by name and by their usual default addresses (VirtualBox host-only is 192.168.56.x).
const VIRTUAL_NAME = /(docker|^br-|veth|virbr|vEthernet|VirtualBox|VMware|Hyper-V|WSL|utun|^tun|^tap|tailscale|zerotier|wireguard|^wg|vpn|loopback|bluetooth)/i;
const VIRTUAL_ADDR = /^(192\.168\.56\.|192\.168\.99\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

// Every IPv4 address on this computer's network cards, best first: private (home/office) addresses on real
// cards, then the rest, then virtual ones. `preferred` (the address the computer reaches the internet from)
// goes first when it's one of them.
function lanAddresses(interfaces = os.networkInterfaces(), preferred = '') {
  const all = [];
  for (const [name, list] of Object.entries(interfaces || {})) {
    for (const a of list || []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (!v4 || a.internal || /^169\.254\./.test(a.address)) continue;
      const virtual = VIRTUAL_NAME.test(name) || VIRTUAL_ADDR.test(a.address);
      all.push({ address: a.address, rank: a.address === preferred ? 0 : virtual ? 3 : PRIVATE.test(a.address) ? 1 : 2 });
    }
  }
  return all.sort((x, y) => x.rank - y.rank).map(x => x.address).filter((a, i, arr) => arr.indexOf(a) === i);
}

// The best address for a phone ("" with no network card)
function lanAddress(interfaces, preferred = '') { return lanAddresses(interfaces, preferred)[0] || ''; }

// The address this computer uses to reach other networks, so the Wi-Fi card wins over virtual ones. A UDP
// "connect" sends nothing; it only asks the system which card it would use. "" when there's no route.
function routeAddress(dgram = require('dgram')) {
  return new Promise(resolve => {
    let sock;
    try { sock = dgram.createSocket('udp4'); } catch { return resolve(''); }
    const done = ip => { try { sock.close(); } catch { /* closed */ } resolve(ip || ''); };
    sock.on('error', () => done(''));
    try {
      sock.connect(53, '1.1.1.1', err => { if (err) return done(''); try { done(sock.address().address); } catch { done(''); } });
    } catch { done(''); }
  });
}

function splitHost(hostHeader) {
  const h = String(hostHeader || '');
  const m = h.match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/);
  return m ? { name: m[1], port: m[2] || '' } : { name: h, port: '' };
}

// publicUrl: PUBLIC_URL if set. protocol/host: from the request. listenHost: the HOST the server listens on.
function phoneBase({ publicUrl, protocol = 'http', host, listenHost, interfaces, preferred = '' } = {}) {
  if (publicUrl) return { base: String(publicUrl).replace(/\/+$/, ''), reachable: true };
  const { name, port } = splitHost(host);
  const loopbackOnly = /^(localhost|127\.|::1$|\[::1\])/i.test(String(listenHost || ''));
  if (!isLoopback(name)) return { base: `${protocol}://${host}`, reachable: !loopbackOnly };
  const ip = lanAddress(interfaces, preferred);
  if (!ip) return { base: `${protocol}://${host}`, reachable: false, noNetwork: true };
  return { base: `${protocol}://${ip}${port ? ':' + port : ''}`, reachable: !loopbackOnly, loopbackOnly };
}

module.exports = { phoneBase, lanAddress, lanAddresses, routeAddress, isLoopback };
