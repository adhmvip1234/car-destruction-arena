// Two-player LAN play over a WebRTC data channel.
//
// There is no server anywhere: the two phones exchange one short connection
// code by hand (copy it, send it to your friend on WhatsApp, he pastes it), and
// from then on the gameplay packets go straight between the two devices over
// the local network. The code is just the SDP text base64-encoded - it is long,
// which is why it is copied rather than typed.
//
// Host = the phone that started the match. It runs the physics for both cars
// and sends the guest a snapshot; the guest sends back its driving input.
// That keeps the two phones from fighting over one shared world.

const CODE_PREFIX = 'CDA2:';

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// The SDP is mostly boilerplate, so it gets deflated before base64 - about half
// the length, which matters when the code has to fit in a chat message.
async function enc(sdp) {
  const bytes = new TextEncoder().encode(sdp);
  if (typeof CompressionStream === 'function') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const stream = new Blob([bytes]).stream().pipeThrough(cs);
      const buf = new Uint8Array(await new Response(stream).arrayBuffer());
      return CODE_PREFIX + b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) {
      /* fall through to the plain form */
    }
  }
  return 'CDA1:' + btoa(unescape(encodeURIComponent(sdp)));
}

async function dec(code) {
  const raw = String(code || '').trim().replace(/\s+/g, '');
  if (raw.startsWith('CDA1:')) {
    return decodeURIComponent(escape(atob(raw.slice(5))));
  }
  const body = (raw.startsWith(CODE_PREFIX) ? raw.slice(CODE_PREFIX.length) : raw).replace(/-/g, '+').replace(/_/g, '/');
  const bytes = unb64(body);
  if (typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return await new Response(stream).text();
  }
  return new TextDecoder().decode(bytes);
}

export class Net {
  constructor(opts) {
    const o = opts || {};
    this.role = null;
    this.pc = null;
    this.ch = null;
    this.connected = false;
    this.onMessage = o.onMessage || function () {};
    this.onStatus = o.onStatus || function () {};
    this.onClose = o.onClose || function () {};
    this._lastSend = 0;
  }

  _status(s) {
    this.onStatus(s);
  }

  _newPc() {
    // No ICE servers on purpose: both phones are on the same Wi-Fi, so their
    // own host candidates are enough. Nothing leaves the local network.
    const pc = new RTCPeerConnection({ iceServers: [] });
    pc.oniceconnectionstatechange = () => {
      if (!pc) return;
      const st = pc.iceConnectionState;
      if (st === 'failed' || st === 'disconnected') {
        this.connected = false;
        this.onClose(st);
      }
    };
    return pc;
  }

  _wire() {
    const ch = this.ch;
    if (!ch) return;
    ch.binaryType = 'arraybuffer';
    ch.onopen = () => {
      this.connected = true;
      this._status('connected');
    };
    ch.onclose = () => {
      this.connected = false;
      this.onClose('closed');
    };
    ch.onmessage = (e) => {
      let msg = null;
      try {
        msg = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data));
      } catch (err) {
        return;
      }
      this.onMessage(msg);
    };
  }

  _iceDone(timeoutMs) {
    const pc = this.pc;
    if (!pc) return Promise.resolve();
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        pc.removeEventListener('icegatheringstatechange', check);
        resolve();
      };
      const check = () => {
        if (pc.iceGatheringState === 'complete') finish();
      };
      pc.addEventListener('icegatheringstatechange', check);
      setTimeout(finish, timeoutMs || 4000);
    });
  }

  // ---- host: make the code the friend pastes ----
  async host() {
    this.role = 'host';
    this.pc = this._newPc();
    this.ch = this.pc.createDataChannel('cda', { ordered: true });
    this._wire();
    this._status('offering');
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await this._iceDone();
    return enc(this.pc.localDescription.sdp);
  }

  // ---- host: the friend's answer comes back ----
  async acceptAnswer(code) {
    if (!this.pc) throw new Error('no offer yet');
    await this.pc.setRemoteDescription({ type: 'answer', sdp: await dec(code) });
    this._status('connecting');
  }

  // ---- guest: take the host's code, make the reply code ----
  async join(code) {
    this.role = 'guest';
    this.pc = this._newPc();
    this.pc.ondatachannel = (e) => {
      this.ch = e.channel;
      this._wire();
    };
    await this.pc.setRemoteDescription({ type: 'offer', sdp: await dec(code) });
    const ans = await this.pc.createAnswer();
    await this.pc.setLocalDescription(ans);
    await this._iceDone();
    return enc(this.pc.localDescription.sdp);
  }

  send(obj) {
    if (!this.connected || !this.ch || this.ch.readyState !== 'open') return false;
    try {
      this.ch.send(JSON.stringify(obj));
      return true;
    } catch (e) {
      return false;
    }
  }

  close() {
    this.connected = false;
    try {
      if (this.ch) this.ch.close();
    } catch (e) {}
    try {
      if (this.pc) this.pc.close();
    } catch (e) {}
    this.ch = null;
    this.pc = null;
  }
}
