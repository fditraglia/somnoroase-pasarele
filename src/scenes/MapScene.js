import Phaser from 'phaser';
import { W, H, FONT_DISPLAY, COLOR } from '../constants.js';
import { view, bindView } from '../view.js';
import { txt, button, panel, iconButton, withEmoji } from '../ui.js';
import { queuePictures, loadPictures, pictureKey } from '../world/pictures.js';
import { music } from '../audio/synth.js';
import { voice } from '../audio/voice.js';
import { TOPICS, iconOf, wordsOf } from '../data/content.js';
import { progress } from '../state/progress.js';
import { TIERS } from '../game/rounds.js';
import { Backdrop } from '../world/backdrop.js';

const STAR_COLOR = ['#5a5390', '#d99a6c', '#dfe3ee', '#ffd166']; // none, 1, 2, 3 stars

// Topic picker. Every topic is open from the start; a topic opens into its
// word list (tap to hear) and three levels of increasing language depth.
export default class MapScene extends Phaser.Scene {
  constructor() {
    super('Map');
  }

  // Everyday topics and holidays have a page each.
  init() {
    this.holidays = !!this.registry.get('holidays');
    this.topics = TOPICS.filter((t) => !!t.holiday === this.holidays);
  }

  preload() {
    queuePictures(this, this.topics.map(iconOf));
  }

  create() {
    this.backdrop = new Backdrop(this, { tree: false, night: 0.9 });
    this.add.rectangle(W / 2, H / 2, 4000, H * 2, 0x0d0830, 0.42);

    [[false, 'Teme', 'Topics'], [true, 'Sărbători', 'Holidays']].forEach(([holidays, ro, en], i) => {
      const here = holidays === this.holidays;
      button(this, W / 2 - 112 + i * 224, 36, `${ro}  ·  ${en}`, {
        w: 212, h: 44, fontSize: 19, depth: 20,
        fill: here ? 0xffd166 : 0x2a1f63, stroke: here ? 0x4a2148 : 0xfff0c8, color: here ? COLOR.ink : '#ffffff',
        onClick: () => { if (!here && !this.modal) { this.registry.set('holidays', holidays); this.scene.restart(); } },
      });
    });
    this.backBtn = iconButton(this, 0, 36, '‹', () => this.scene.start('Title'), { fontSize: 30 });
    this.statText = txt(this, 0, 22, `★ ${progress.totalStars()} / ${TOPICS.length * TIERS.length * 3}`, {
      fontFamily: FONT_DISPLAY, fontSize: '20px', color: COLOR.gold, fontStyle: '500',
    }).setOrigin(1, 0);

    // The few holidays get larger cards than the many topics.
    const [cols, zoom] = this.holidays ? [3, 1.6] : [5, 1];
    const cw = 190;
    const ch = 91; // five rows fit, so there is room for 25 topics
    const gx = 10;
    const gy = this.holidays ? 14 : 7;
    const top = this.holidays ? 130 : 80;
    this.topics.forEach((topic, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, this.topics.length - row * cols);
      const left = (W - (inRow * (cw * zoom + gx) - gx)) / 2;
      const x = (this.holidays ? left : (W - (cols * (cw + gx) - gx)) / 2) + (i % cols) * (cw * zoom + gx);
      this.topicCard(topic, x, top + row * (ch * zoom + gy), cw, ch, zoom);
    });

    this.modal = null;
    bindView(this, () => {
      this.backBtn.setX(view.left + 36);
      this.statText.setX(view.right - 18);
    });
    this.events.once('shutdown', () => voice.stop());
    this.input.once('pointerdown', () => music.start());
  }

  topicCard(topic, x, y, w, h, zoom) {
    const c = this.add.container(x + (w * zoom) / 2, y + (h * zoom) / 2).setScale(zoom);
    const g = this.add.graphics();
    const draw = (hover) => {
      g.clear();
      g.fillStyle(0x0d0830, 0.35).fillRoundedRect(-w / 2, -h / 2 + 4, w, h, 14);
      g.fillStyle(hover ? 0x3d318a : 0x2a1f63, 0.95).fillRoundedRect(-w / 2, -h / 2, w, h, 14);
      g.lineStyle(2.5, 0xfff0c8, hover ? 1 : 0.75).strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
    };
    draw(false);
    const key = pictureKey(this, iconOf(topic));
    const icon = key ? [this.add.image(-w / 2 + 32, -h / 2 + 30, key).setDisplaySize(46, 46)] : [];
    const title = txt(this, -w / 2 + 60, -h / 2 + 6, topic.ro, { fontFamily: FONT_DISPLAY, fontSize: '19px', color: '#ffffff', fontStyle: '600' });
    title.setScale(Math.min(1, (w - 68) / title.width));
    const sub = txt(this, -w / 2 + 60, -h / 2 + 31, topic.en, { fontSize: '14px', color: COLOR.pale, fontStyle: '700' });
    c.add([g, ...icon, title, sub]);

    // one star per level: gray until played, then bronze / silver / gold
    TIERS.forEach((tier, i) => {
      const lv = progress.level(topic.id, tier.id);
      c.add(txt(this, -w / 2 + 22 + i * 26, h / 2 - 36, '★', {
        fontSize: '22px', color: STAR_COLOR[lv ? lv.stars : 0], fontStyle: '800',
      }));
    });
    // share of the topic's words that are well known
    const m = progress.mastery(topic);
    const bar = this.add.graphics();
    bar.fillStyle(0xffffff, 0.16).fillRoundedRect(-w / 2 + 104, h / 2 - 22, w - 118, 7, 3.5);
    if (m > 0) bar.fillStyle(0xb6f5a8, 1).fillRoundedRect(-w / 2 + 104, h / 2 - 22, Math.max(7, (w - 118) * m), 7, 3.5);
    c.add(bar);

    c.list.forEach((o) => { if (o.setResolution) o.setResolution(Math.max(1, view.zoom * zoom)); }); // stay sharp when enlarged
    c.setSize(w, h);
    c.setInteractive({ useHandCursor: true });
    c.on('pointerover', () => draw(true));
    c.on('pointerout', () => draw(false));
    c.on('pointerup', () => { if (!this.modal) this.openTopic(topic); });
  }

  openTopic(topic) {
    const objs = [];
    const add = (o) => { objs.push(o); return o; };
    const close = () => { voice.stop(); objs.forEach((o) => o.destroy()); this.modal = null; };
    this.modal = objs;

    add(this.add.rectangle(W / 2, H / 2, 4000, H * 2, 0x0d0830, 0.6).setDepth(39).setInteractive());
    add(panel(this, W / 2, 292, 972, 536));
    const icon = pictureKey(this, iconOf(topic));
    if (icon) add(this.add.image(104, 66, icon).setDisplaySize(60, 60).setDepth(41));
    add(txt(this, icon ? 144 : 76, 44, topic.ro, { fontFamily: FONT_DISPLAY, fontSize: '34px', color: COLOR.gold, fontStyle: '600' }).setDepth(41));
    add(txt(this, icon ? 146 : 80, 88, `${topic.en}  ·  tap a word to hear it`, { fontSize: '16px', color: COLOR.pale, fontStyle: '700' }).setDepth(41));
    add(iconButton(this, 964, 62, '✕', close, { depth: 50 }));

    // word list
    const words = wordsOf(topic);
    const loaded = loadPictures(this, words);
    const cw = 158;
    const ch = 98;
    words.forEach((w, i) => {
      const cx = 72 + (i % 4) * (cw + 6) + cw / 2;
      const cy = 126 + Math.floor(i / 4) * (ch + 6) + ch / 2;
      const g = add(this.add.graphics().setDepth(41));
      g.fillStyle(0x2f2670, 1).fillRoundedRect(cx - cw / 2, cy - ch / 2, cw, ch, 12);
      g.lineStyle(2, 0xfff0c8, 0.5).strokeRoundedRect(cx - cw / 2, cy - ch / 2, cw, ch, 12);
      // painted pictures appear as soon as they have loaded
      const pic = add(this.add.image(cx - cw / 2 + 32, cy - 10, '__DEFAULT').setVisible(false).setDepth(42));
      loaded.then(() => {
        const key = pic.active && pictureKey(this, w);
        if (key) pic.setTexture(key).setDisplaySize(54, 54).setVisible(true);
      });
      const ro = add(txt(this, cx - cw / 2 + 62, cy - 36, w.ro, { fontFamily: FONT_DISPLAY, fontSize: '20px', color: '#ffffff', fontStyle: '600' }).setDepth(42));
      ro.setScale(Math.min(1, (cw - 68) / ro.width));
      const en = add(txt(this, cx - cw / 2 + 62, cy - 10, w.en, { fontSize: '14px', color: COLOR.pale, fontStyle: '700', lineSpacing: -4, wordWrap: { width: cw - 66 } }).setDepth(42));
      en.setScale(Math.min(1, (cw - 68) / en.width));
      // how well the word is known, out of five
      const s = progress.strength(w.ro);
      for (let k = 0; k < 5; k += 1) {
        add(this.add.circle(cx - cw / 2 + 68 + k * 13, cy + 34, 4, k < s ? 0xb6f5a8 : 0xffffff, k < s ? 1 : 0.2).setDepth(42));
      }
      const zone = add(this.add.zone(cx, cy, cw, ch).setInteractive({ useHandCursor: true }).setDepth(43));
      zone.on('pointerup', () => {
        music.start();
        const clip = w.a.e ?? w.a.w;
        voice.load(this, [clip]).then(() => voice.play(clip));
        this.tweens.add({ targets: pic, scale: pic.scale * 1.25, duration: 120, yoyo: true });
      });
    });

    // the three levels
    TIERS.forEach((tier, i) => {
      const lv = progress.level(topic.id, tier.id);
      const bx = 848;
      const by = 176 + i * 116;
      const c = add(this.add.container(bx, by).setDepth(50));
      const bw = 232;
      const bh = 104;
      const g = this.add.graphics();
      const draw = (hover) => {
        g.clear();
        g.fillStyle(0x0d0830, 0.35).fillRoundedRect(-bw / 2, -bh / 2 + 4, bw, bh, 16);
        g.fillStyle(hover ? 0xffffff : 0xfff0c8, 1).fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
        g.lineStyle(3, 0x4a2148, 1).strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
      };
      draw(false);
      const head = txt(this, -bw / 2 + 14, -bh / 2 + 6, `${tier.icon} ${tier.ro}`, { fontFamily: withEmoji(FONT_DISPLAY), fontSize: '23px', color: COLOR.ink, fontStyle: '600' });
      const stars = txt(this, bw / 2 - 12, -bh / 2 + 9, '★'.repeat(lv ? lv.stars : 0) + '☆'.repeat(3 - (lv ? lv.stars : 0)), { fontSize: '20px', color: '#b5651d', fontStyle: '800' }).setOrigin(1, 0);
      const blurb = txt(this, -bw / 2 + 14, -bh / 2 + 42, `${tier.en}. ${tier.blurb}`, { fontSize: '14px', color: '#5a3a2a', fontStyle: '700', wordWrap: { width: bw - 28 }, lineSpacing: -2 });
      c.add([g, head, stars, blurb]);
      c.setSize(bw, bh);
      c.setInteractive({ useHandCursor: true });
      c.on('pointerover', () => draw(true));
      c.on('pointerout', () => draw(false));
      c.on('pointerup', () => { music.start(); this.scene.start('Game', { topicId: topic.id, tier: tier.id }); });
    });

    // on a holiday: what people say to each other
    const said = topic.greeting ?? [];
    said.forEach((g, i) => {
      const h = said.length > 1 ? 40 : 60;
      const y = said.length > 1 ? 488 + i * 45 : 505;
      add(button(this, 848, y, `🔊 ${g.ro}`, {
        w: 232, h, fontSize: 18, fill: 0xffd166, onClick: () => { music.start(); voice.load(this, [g.a]).then(() => voice.play(g.a)); },
      })).label.setY(said.length > 1 ? -9 : -12);
      const en = add(txt(this, 848, y + (said.length > 1 ? 11 : 14), g.en, { fontSize: '13px', color: '#5a3a2a', fontStyle: '700' }).setOrigin(0.5).setDepth(51));
      en.setScale(Math.min(1, 212 / en.width));
    });

    // fetch this topic's spoken words in the background
    voice.load(this, [...words.map((w) => w.a.e ?? w.a.w), ...said.map((g) => g.a)]);
  }
}
