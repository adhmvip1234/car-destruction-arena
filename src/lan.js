// The "لعب مع صاحبك" screen: two phones on the same Wi-Fi, no server.
// One player makes a code, sends it on WhatsApp, the other makes a reply code,
// and the match starts as soon as both sides are connected.
import { Net } from './net.js';

const $ = (id) => document.getElementById(id);
const GAME_URL = 'https://adhmvip1234.github.io/car-destruction-arena/';

function waLink(text) {
  return 'https://wa.me/?text=' + encodeURIComponent(text);
}

function copyText(el) {
  if (!el) return;
  const text = el.value || el.textContent || '';
  try {
    el.focus();
    el.select();
  } catch (e) {}
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {
      try {
        document.execCommand('copy');
      } catch (e) {}
    });
  } else {
    try {
      document.execCommand('copy');
    } catch (e) {}
  }
}

export class LanLink {
  constructor(opts) {
    const o = opts || {};
    this.onMatchStart = o.onMatchStart || function () {};
    this.onPeer = o.onPeer || function () {};
    this.onEnd = o.onEnd || function () {};
    this.role = null;
    this.net = null;
    this.remoteInput = { th: 0, br: 0, st: 0, hb: 0 };
    this.peerInfo = null;
    this.started = false;
    this._bindUI();
  }

  get connected() {
    return !!(this.net && this.net.connected);
  }

  _bindUI() {
    const host = $('btnLanHost');
    if (!host) return;
    host.addEventListener('click', () => this.makeCode());
    $('btnLanJoin').addEventListener('click', () => this._showJoin());
    $('btnLanConnect').addEventListener('click', () => this._finishHost());
    $('btnLanReply').addEventListener('click', () => this._makeReply());
    $('btnLanCopyOffer').addEventListener('click', () => {
      copyText($('lanOffer'));
      this._status('اتنسخ. ابعته لصاحبك.');
    });
    $('btnLanCopyAnswer').addEventListener('click', () => {
      copyText($('lanAnswerOut'));
      this._status('اتنسخ. ابعته لصاحبك.');
    });
    $('btnLanShareOffer').addEventListener('click', () => {
      const code = $('lanOffer').value;
      window.open(
        waLink(
          'العب معايا Car Destruction Arena على نفس الواي فاي 🏁\n' +
            'افتح اللعبة: ' +
            GAME_URL +
            '\nواختار «لعب مع صاحبك» ← «عندي كود» ← والصق الكود ده:\n\n' +
            code
        ),
        '_blank'
      );
    });
    $('btnLanShareAnswer').addEventListener('click', () => {
      const code = $('lanAnswerOut').value;
      window.open(waLink('ده ردي على كود اللعب 🏁 ارجع للعبة والصق الرد ده:\n\n' + code), '_blank');
    });
    const back = $('btnLanBack');
    if (back) {
      back.addEventListener('click', () => {
        this.close();
        if (typeof window.__cdaToMenu === 'function') window.__cdaToMenu();
      });
    }
  }

  _status(s) {
    const el = $('lanStatus');
    if (el) el.textContent = s;
  }

  _newNet() {
    if (this.net) this.net.close();
    this.net = new Net({
      onStatus: (s) => {
        if (s === 'connected') {
          this._status('متصلين! بنبدأ اللعبة…');
          this._startMatch();
        } else if (s === 'connecting') {
          this._status('بنتصل…');
        } else if (s === 'offering') {
          this._status('جهزنا الكود، ابعته لصاحبك.');
        }
      },
      onMessage: (m) => this._message(m),
      onClose: () => {
        this._status('الاتصال اتقطع.');
        this.started = false;
        this.onEnd();
      },
    });
  }

  _showHost() {
    $('lanHostPanel').classList.remove('hidden');
    $('lanJoinPanel').classList.add('hidden');
  }

  _showJoin() {
    $('lanHostPanel').classList.add('hidden');
    $('lanJoinPanel').classList.remove('hidden');
    this._status('الصق كود صاحبك.');
  }

  async makeCode() {
    this._showHost();
    this.role = 'host';
    this._newNet();
    try {
      const code = await this.net.host();
      $('lanOffer').value = code;
      this._status('الكود جاهز — ابعته لصاحبك.');
    } catch (e) {
      this._status('حصلت مشكلة في الكود: ' + (e && e.message));
    }
  }

  async _finishHost() {
    const answer = $('lanAnswer').value.trim();
    if (!answer) {
      this._status('لسه محطتش رد صاحبك.');
      return;
    }
    try {
      await this.net.acceptAnswer(answer);
      this._status('بنتصل…');
    } catch (e) {
      this._status('الرد مش مقروء — اتأكد إنك نسخته كله.');
    }
  }

  async _makeReply() {
    const code = $('lanOfferIn').value.trim();
    if (!code) {
      this._status('الصق كود صاحبك الأول.');
      return;
    }
    this.role = 'guest';
    this._newNet();
    try {
      const reply = await this.net.join(code);
      $('lanAnswerOut').value = reply;
      $('lanReplyWrap').classList.remove('hidden');
      this._status('الرد جاهز — ابعته لصاحبك، واللعبة هتبدأ لوحدها.');
    } catch (e) {
      this._status('الكود مش مقروء — اتأكد إنك نسخته كله.');
    }
  }

  _startMatch() {
    if (this.started) return;
    this.started = true;
    // the match is set up first, so the host knows which car it is driving
    // by the time the hello goes out
    this.onMatchStart(this.role, this.peerInfo);
    if (this.role === 'host') {
      this.send({ t: 'hello', car: this.myCar || null, name: this.myName || '' });
    }
  }

  _message(m) {
    if (!m || !m.t) return;
    if (m.t === 'hello') {
      this.peerInfo = { car: m.car, name: m.name };
      this.onPeer(m);
      return;
    }
    if (m.t === 'in') {
      this.remoteInput = { th: +m.th || 0, br: +m.br || 0, st: +m.st || 0, hb: m.hb ? 1 : 0 };
      return;
    }
    this.onPeer(m);
  }

  send(obj) {
    return this.net ? this.net.send(obj) : false;
  }

  close() {
    this.started = false;
    if (this.net) this.net.close();
    this.net = null;
  }
}
