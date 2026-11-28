// Cut36 — stylised "looks" pack (pure FFmpeg filter treatments).
//
// Every look maps a WxH video stream to a WxH yuv420p (tv range) stream at the same fps and duration.
//
//   `[in]${lookChain(id, opts)}[out]`
//
// lookChain() returns a filtergraph FRAGMENT with a single input and a single output and no external
// (-i) inputs. Simple looks are plain comma chains. Looks that need split/blend or a generated pattern
// contain internal sub-chains separated by `;` with uniquely-named pads (`[lk<uid>…]`) and in-graph
// sources (color/geq) — the fragment still starts with the filter that consumes the input and ends with
// the filter that produces the output, so it composes exactly like a chain (`a,${chain},b` also works).
// Pad names are unique per call (module counter, or pass opts.uid for deterministic names), so the same
// look can be used many times inside one -filter_complex.
//
// Scale-dependent values derive from w/h (tuned at 720x1280, verified at 1080x1920).
// Pass the fragment to ffmpeg as an argv element (spawn, no shell) — it contains single quotes.

const hex = (c) => {
  let s = String(c).trim().replace(/^#|^0x/i, '');
  if (s.length === 3) s = s.replace(/./g, '$&$&');
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const num = (n, d = 4) => String(Number(Number(n).toFixed(d)));
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const END = 'format=yuv420p:color_ranges=tv';

/** lutrgb mapping a neutral (r=g=b) image through a colour ramp. stops: [[pos 0..1, '#hex'], ...] */
function ramp(stops) {
  const pts = stops.map(([p, c]) => [Math.round(p * 255), hex(c)]);
  const ch = (k) => {
    let e = String(pts[pts.length - 1][1][k]);
    for (let i = pts.length - 2; i >= 0; i--) {
      const [p0, c0] = pts[i];
      const [p1, c1] = pts[i + 1];
      const m = num((c1[k] - c0[k]) / Math.max(1, p1 - p0));
      e = `if(lt(val,${p1}),${c0[k]}+(val-${p0})*(${m}),${e})`;
    }
    return e;
  };
  return `lutrgb=r='${ch(0)}':g='${ch(1)}':b='${ch(2)}'`;
}

/** lutrgb mapping an N-level dithered neutral image (after the additive bayer pattern) onto N flat tones. */
function tones(colors) {
  const cs = colors.map(hex);
  const n = cs.length;
  const ch = (k) => {
    let e = String(cs[n - 1][k]);
    for (let i = n - 2; i >= 0; i--) e = `if(lt(val,${Math.ceil(((i + 1) * 255) / (n - 1))}),${cs[i][k]},${e})`;
    return e;
  };
  return `lutrgb=r='${ch(0)}':g='${ch(1)}':b='${ch(2)}'`;
}

// 8x8 Bayer index (0..63) as an ffmpeg expression in X,Y.
const m2 = (k) => {
  const bx = `mod(floor(X/${1 << k}),2)`;
  const by = `mod(floor(Y/${1 << k}),2)`;
  return `(2*mod(${bx}+${by},2)+${by})`;
};
const BAYER64 = `(16*${m2(0)}+4*${m2(1)}+${m2(2)})`;

// Deterministic 0..1 hash of an expression (for seeded "random" in geq / timeline expressions).
const hash = (a) => `(sin(${a})*43758.5453-floor(sin(${a})*43758.5453))`;

function build(id, o) {
  const { w, h, fps, seed } = o;
  const S = w / 720; // tuning reference width
  const px = (v) => Math.max(1, Math.round(v * S));
  const L = (n) => `[lk${o.uid}${n}]`;
  // one static pattern frame (repeated by blend's framesync), rgb planar
  const pat = (pw, ph, r, g = r, b = r) =>
    `color=c=black:s=${pw}x${ph}:r=${fps},trim=end_frame=1,format=gbrp,geq=r='${r}':g='${g}':b='${b}'`;
  // integer-block low-res grid + nearest upscale back to exactly WxH
  const grid = (bs) => {
    const lw = Math.ceil(w / bs);
    const lh = Math.ceil(h / bs);
    const up = `scale=${lw * bs}:${lh * bs}:flags=neighbor` + (lw * bs !== w || lh * bs !== h ? `,crop=${w}:${h}` : '');
    return { lw, lh, up };
  };
  // ordered (Bayer) dither to `levels` per channel: [gbrp lowres] -> + pattern (clipped add). amp 0..1 = dither strength
  const dither = (lw, lh, levels, amp = 1, t = '') => {
    const step = 255 / (levels - 1);
    const e = `(${BAYER64}+0.5)/64*${num(step * amp)}+${num((step * (1 - amp)) / 2)}`;
    return `${L(t + 'm')};${pat(lw, lh, e)}${L(t + 'p')};${L(t + 'm')}${L(t + 'p')}blend=all_mode=addition`;
  };
  // luma bloom on a yuv420p stream (quarter-res blur screened back)
  const bloom = (amt, t = '', lift = 0) =>
    `format=yuv420p,split${L(t + 'a')}${L(t + 'b')};${L(t + 'b')}scale=${even(w / 4)}:${even(h / 4)}:flags=bilinear,` +
    (lift ? `lutyuv=y='clip((val-${lift})*${num(255 / (255 - lift))},0,255)',` : '') +
    `gblur=sigma=${num(5 * S)},scale=${w}:${h}:flags=bilinear${L(t + 'c')};` +
    `${L(t + 'a')}${L(t + 'c')}blend=c0_mode=screen:c0_opacity=${amt}`;
  // horizontal scanlines on a yuv420p stream: one static pattern frame multiplied into luma
  const scan = (period, thick, alpha, t = 's') =>
    `format=yuv420p${L(t + '0')};color=c=black:s=${w}x${h}:r=${fps},trim=end_frame=1,format=yuv420p,` +
    `geq=lum='if(lt(mod(Y,${period}),${thick}),${Math.round(255 * (1 - alpha))},255)':cb=128:cr=128${L(t + '1')};` +
    `${L(t + '0')}${L(t + '1')}blend=c0_mode=multiply`;

  switch (id) {
    case 'pixelate': {
      const { lw, lh, up } = grid(px(10));
      // Reduced palette in YUV: 7 luma steps x coarse chroma steps centred on neutral, so greys stay grey
      // (per-channel RGB quantising speckles near-neutral walls/skin with colour).
      const qc = `clip(128+round((val-128)/34)*34,16,240)`;
      return (
        `eq=saturation=1.6:contrast=1.15,scale=${lw}:${lh}:flags=area,format=yuv444p,` +
        `lutyuv=y='clip(16+round((val-16)/36.5)*36.5,16,235)':u='${qc}':v='${qc}',${up},${END}`
      );
    }
    case 'bit1': {
      const { lw, lh, up } = grid(px(3));
      return (
        `scale=${lw}:${lh}:flags=area,eq=contrast=1.25:brightness=0.02,hue=s=0,format=gbrp` +
        dither(lw, lh, 2) +
        `,lutrgb=r='if(lt(val,255),0,255)':g='if(lt(val,255),0,255)':b='if(lt(val,255),0,255)',${up},${END}`
      );
    }
    case 'gameboy': {
      const { lw, lh, up } = grid(px(4.5));
      return (
        `scale=${lw}:${lh}:flags=area,eq=contrast=1.2:brightness=0.03,hue=s=0,format=gbrp` +
        dither(lw, lh, 4) +
        `,${tones(['#0f380f', '#306230', '#8bac0f', '#c4dc4c'])},${up},${END}`
      );
    }
    case 'halftone': {
      const p = Math.max(6, Math.round(14 * S)); // dot pitch
      const k = num((2 * Math.PI) / p);
      // 45-degree round-dot threshold screen
      const e = `127.5+127.5*cos(${k}*(X+Y)/1.41421)*cos(${k}*(X-Y)/1.41421)`;
      const gain = num(0.9 * p);
      const hard = `clip((val-127.5)*${gain}+127.5,0,255)`;
      return (
        `eq=contrast=1.2:brightness=0.06:gamma=1.2,hue=s=0,format=gbrp${L('m')};${pat(w, h, e)}${L('p')};` +
        `${L('m')}${L('p')}blend=all_mode=average,lutrgb=r='${hard}':g='${hard}':b='${hard}',` +
        `${ramp([[0, '#15131c'], [1, '#ffd62e']])},${END}`
      );
    }
    case 'thermal': {
      return (
        `scale=${even(w / 6)}:${even(h / 6)}:flags=area,hue=s=0,eq=contrast=1.35,gblur=sigma=1.1,` +
        `scale=${w}:${h}:flags=bicubic,format=gbrp,` +
        ramp([[0, '#000008'], [0.14, '#1c0a8a'], [0.32, '#8a00a8'], [0.5, '#e0245a'], [0.66, '#fa6e12'], [0.82, '#ffc21e'], [0.93, '#fff27a'], [1, '#ffffff']]) +
        `,${END}`
      );
    }
    case 'infrared': {
      return (
        `format=gbrp,colorchannelmixer=rr=0.3:rg=1.1:rb=-0.4:gr=0.7:gg=-0.1:gb=0.4:br=0.3:bg=0.5:bb=0.2,` +
        `colorbalance=rm=0.3:gm=-0.2:bm=0.12:rh=0.18:gh=-0.08:bh=0.06:rs=-0.12:gs=0.02:bs=0.2,` +
        `eq=saturation=1.6:contrast=1.15,` +
        bloom(0.45, 'h', 110) +
        `,${END}`
      );
    }
    case 'chrome': {
      return (
        `scale=${even(w / 2)}:${even(h / 2)}:flags=bilinear,hue=s=0,eq=contrast=1.25,gblur=sigma=${num(2.2)},` +
        `scale=${w}:${h}:flags=bicubic,format=gbrp,` +
        ramp([[0, '#04060c'], [0.16, '#5d6f8c'], [0.27, '#0c1220'], [0.45, '#c3d2e8'], [0.57, '#3d4a63'], [0.74, '#f2f8ff'], [0.86, '#8da4c6'], [1, '#ffffff']]) +
        `,unsharp=lx=5:ly=5:la=0.8,${END}`
      );
    }
    case 'phosphor': {
      return (
        `hue=s=0,eq=contrast=1.6:brightness=-0.12,unsharp=lx=13:ly=13:la=1.6,lagfun=decay=0.93:planes=1,format=gbrp,` +
        ramp([[0, '#000403'], [0.42, '#002b23'], [0.74, '#00cf96'], [0.92, '#8dffe6'], [1, '#f2fffb']]) +
        `,` +
        bloom(0.5, 'g') +
        `,${scan(px(4), px(1), 0.5)},${END}`
      );
    }
    case 'edges':
    case 'blueprint': {
      const g = Math.max(4, Math.round(30 * S)); // grid pitch at half res
      const lines =
        id === 'blueprint'
          ? `lutyuv=y='clip(val*0.8,0,255)',drawgrid=w=${g}:h=${g}:t=1:c=white@0.09,drawgrid=w=${g * 4}:h=${g * 4}:t=1:c=white@0.16,`
          : '';
      const core =
        `scale=${even(w / 2)}:${even(h / 2)}:flags=area,gblur=sigma=1,edgedetect=low=0.05:high=0.13,${lines}` +
        `scale=${w}:${h}:flags=bicubic,format=gbrp`;
      const bold = `clip(val*3.2,0,255)`;
      if (id === 'edges') return `${core},lutrgb=r='${bold}':g='${bold}':b='${bold}',${bloom(0.7, 'g')},${END}`;
      return `${core},${ramp([[0, '#0a2e7d'], [0.3, '#eaf5ff'], [1, '#ffffff']])},${END}`;
    }
    case 'vhs': {
      const mh = Math.ceil(h / 4);
      const band = `lt(abs(Y-mod(T*0.37+0.15,1.25)*${mh}),${Math.max(2, Math.round(mh * 0.022))})`; // roaming tracking band
      const wob =
        `${num(3 * S)}*sin(Y/9+T*4)+${num(3.5 * S)}*(${hash(`Y*12.9898+N*78.233+${seed}`)}-0.5)` +
        `+gt(Y,${Math.round(mh * 0.93)})*${num(30 * S)}*(${hash(`Y*3.17+N*41.3+${seed}`)}-0.3)` +
        `+${band}*${num(34 * S)}*(${hash(`Y*7.31+N*13.7+${seed}`)}-0.2)`;
      return (
        `scale=${even(w * 0.36)}:${h}:flags=bilinear,scale=${w}:${h}:flags=bilinear,format=yuv420p,` +
        `unsharp=lx=${2 * px(4) + 1}:ly=3:la=1.3,` +
        `chromashift=cbh=${px(10)}:crh=-${px(7)}:cbv=${px(2)}:edge=smear,gblur=sigma=${num(9 * S)}:sigmaV=0.8:planes=6,` +
        `eq=saturation=1.75:contrast=0.92:brightness=0.05,lutyuv=u='clip(val+7,16,240)':v='clip(val+4,16,240)',` +
        `noise=c0s=24:c0f=t+u:c1s=14:c1f=t:c2s=14:c2f=t:all_seed=${1000 + seed},format=yuv420p${L('m')};` +
        // displacement maps live in yuv420p too (chroma planes carry half the luma shift) — avoids two RGB round trips
        `color=c=black:s=4x${mh}:r=${fps},format=yuv444p,geq=lum='128+${wob}':cb='128+(${wob})/2':cr='128+(${wob})/2',scale=${w}:${h}:flags=neighbor,format=yuv420p${L('x')};` +
        `color=c=black:s=4x4:r=${fps},format=yuv444p,geq=lum=128:cb=128:cr=128,scale=${w}:${h}:flags=neighbor,format=yuv420p${L('y')};` +
        `${L('m')}${L('x')}${L('y')}displace=edge=smear,${scan(px(4), px(2), 0.32)},${END}`
      );
    }
    case 'rgbsplit': {
      const d = px(15);
      return `format=gbrp,rgbashift=rh=-${d}:bh=${d}:rv=${px(3)}:bv=-${px(3)}:edge=smear,eq=contrast=1.12:saturation=1.25,${END}`;
    }
    case 'crt': {
      const sp = Math.max(2, Math.round(4 * S)); // scanline period
      const mw = Math.max(1, Math.round(2 * S)); // aperture stripe width
      const sc = `(0.66+0.34*cos(${num((2 * Math.PI) / sp, 6)}*Y))`;
      const m = (k) => `255*${sc}*(0.72+0.28*eq(mod(floor(X/${mw})+${k},3),0))`;
      const gainE = `clip(val*1.85,0,255)`;
      return (
        `eq=saturation=1.35:contrast=1.1,lenscorrection=k1=0.045:k2=0.01:i=bilinear:fc=black,` +
        bloom(0.6, 'g', 50) +
        `,format=gbrp${L('m')};${pat(w, h, m(0), m(1), m(2))}${L('p')};` +
        `${L('m')}${L('p')}blend=all_mode=multiply,lutrgb=r='${gainE}':g='${gainE}':b='${gainE}',` +
        `vignette=angle=PI/4.6,${END}`
      );
    }
    case 'duotone': {
      const [dark, light] = Array.isArray(o.colors) && o.colors.length >= 2 ? o.colors : ['#1a0f8c', '#ff4f7b'];
      return `hue=s=0,eq=contrast=1.4:brightness=0.02,format=gbrp,${ramp([[0, dark], [1, light]])},${END}`;
    }
    case 'posterize': {
      const q = `floor(val/64)*85`;
      return (
        `eq=saturation=1.9:contrast=1.2,gblur=sigma=${num(1.6 * S)},format=gbrp,` +
        `lutrgb=r='${q}':g='${q}':b='${q}',${END}`
      );
    }
    case 'glitch': {
      const rows = 24;
      const burst = (n) => `gt(${hash(`floor(${n}/4)*7.77+${seed}*3.1`)},0.5)`;
      const act = `gt(${hash(`Y*5.13+floor(N/2)*17.17+${seed}`)},0.86-0.42*${burst('N')})`;
      const amt = `(${hash(`Y*91.7+floor(N/2)*3.33+${seed}*1.7`)}-0.5)`;
      const amp = Math.min(118, 95 * S);
      const xe = (k) => `128+${act}*${amt}*${num(amp * 2 * k)}`;
      const d = px(7);
      return (
        `format=gbrp${L('m')};` +
        `color=c=black:s=2x${rows}:r=${fps},format=gbrp,geq=r='${xe(1.15)}':g='${xe(1)}':b='${xe(0.8)}',scale=${w}:${h}:flags=neighbor${L('x')};` +
        `color=c=0x808080:s=${w}x${h}:r=${fps},format=gbrp${L('y')};` +
        `${L('m')}${L('x')}${L('y')}displace=edge=wrap,` +
        `rgbashift=rh=-${d}:bh=${d}:edge=smear,` +
        `rgbashift=rh=${px(22)}:gh=-${px(8)}:bv=${px(10)}:edge=wrap:enable='${burst('n')}',` +
        `eq=contrast=1.15:saturation=1.3,${END}`
      );
    }
    case 'nightvision': {
      return (
        `hue=s=0,eq=gamma=1.8:contrast=1.25,noise=c0s=28:c0f=t+u:all_seed=${2000 + seed},format=gbrp,` +
        ramp([[0, '#010501'], [0.35, '#0b4a12'], [0.7, '#3fe04a'], [0.9, '#b8ff9c'], [1, '#f0ffe6']]) +
        `,vignette=angle=PI/3.1,` +
        bloom(0.4, 'g') +
        `,${END}`
      );
    }
    case 'kaleido': {
      const tw = even(w / 2);
      const th = even(h / 2);
      return (
        `scale=${tw}:${th}:flags=bicubic,format=yuv420p,split${L('a')}${L('b')};${L('b')}hflip${L('c')};${L('a')}${L('c')}hstack,` +
        `split${L('d')}${L('e')};${L('e')}vflip${L('f')};${L('d')}${L('f')}vstack` +
        (tw * 2 !== w || th * 2 !== h ? `,scale=${w}:${h}` : '') +
        `,${END}`
      );
    }
    case 'sketch': {
      return (
        `hue=s=0,format=gbrp,split${L('a')}${L('b')};${L('b')}negate,gblur=sigma=${num(7 * S)}${L('c')};` +
        `${L('c')}${L('a')}blend=all_mode=dodge,` +
        `lutrgb=r='255*pow(val/255,3.2)':g='250*pow(val/255,3.2)':b='238*pow(val/255,3.2)',${END}`
      );
    }
    default:
      throw new Error(`Unknown look "${id}". Known: ${Object.keys(LOOKS).join(', ')}`);
  }
}

const def = (id, label, description, tags, heavy = false) => ({ id, label, description, tags, heavy });

export const LOOKS = {
  pixelate: def('pixelate', 'Pixel Art', 'Chunky mosaic: area-downscale to a 72-wide grid, reduced flat palette, nearest-neighbour upscale.', ['retro', 'blocky', 'color', 'game']),
  bit1: def('bit1', '1-Bit Dither', 'Pure black & white ordered (Bayer 8x8) dither on a coarse pixel grid.', ['retro', 'dither', 'mono', 'graphic']),
  gameboy: def('gameboy', 'Game Boy', 'Four-tone pea-green Bayer dither on a 160-wide handheld pixel grid.', ['retro', 'dither', 'green', 'game']),
  halftone: def('halftone', 'Halftone', '45-degree round-dot print screen, black ink on pop-art yellow.', ['print', 'dots', 'graphic', 'pop']),
  thermal: def('thermal', 'Thermal Cam', 'False-colour ironbow heat map of soft, low-res luminance.', ['falsecolor', 'sensor', 'color']),
  infrared: def('infrared', 'Infrared Film', 'Aerochrome-style channel swap: greens go magenta, pink mids, teal shadows, halation glow.', ['film', 'falsecolor', 'pink', 'color']),
  chrome: def('chrome', 'Liquid Chrome', 'Smoothed luminance through a banded metallic tone curve with icy blue highlights.', ['metal', 'mono', 'glossy']),
  phosphor: def('phosphor', 'Phosphor Ghost', 'Cyan-green phosphor monitor with decaying temporal trails, scanlines and glow.', ['retro', 'screen', 'green', 'temporal']),
  edges: def('edges', 'Wireframe', 'White Canny edge linework on black.', ['lines', 'mono', 'graphic']),
  blueprint: def('blueprint', 'Blueprint', 'White edge linework on blueprint blue with a drafting grid.', ['lines', 'blue', 'graphic']),
  vhs: def('vhs', 'VHS Tape', 'Soft luma, chroma bleed and shift, tape noise, scanlines, line wobble and a tracking band.', ['retro', 'analog', 'screen', 'temporal']),
  rgbsplit: def('rgbsplit', 'RGB Split', 'Heavy chromatic aberration: red and blue channels pulled apart.', ['glitch', 'color', 'lens']),
  crt: def('crt', 'CRT', 'Barrel-curved tube with scanlines, RGB aperture stripes, bloom and vignette.', ['retro', 'screen', 'analog']),
  duotone: def('duotone', 'Duotone', 'Two-colour gradient map (opts.colors=[dark,light] hex).', ['graphic', 'color', 'poster']),
  posterize: def('posterize', 'Posterize', 'Saturated flat colour bands, four levels per channel.', ['graphic', 'color', 'poster']),
  glitch: def('glitch', 'Glitch', 'Bursts of horizontal slice displacement with per-channel tearing and RGB shift.', ['glitch', 'digital', 'temporal']),
  nightvision: def('nightvision', 'Night Vision', 'Green image-intensifier tube: lifted shadows, heavy grain, bloom and scope vignette.', ['sensor', 'green', 'mono']),
  kaleido: def('kaleido', 'Kaleido', 'Whole frame mirrored four ways around the centre (2x2 symmetry).', ['mirror', 'geometry', 'color']),
  sketch: def('sketch', 'Pencil Sketch', 'Colour-dodge graphite linework on warm paper.', ['lines', 'mono', 'drawing']),
};

function normOpts(opts = {}) {
  const w = Math.round(opts.w ?? 720);
  const h = Math.round(opts.h ?? 1280);
  const fpsNum = Number(opts.fps ?? 30);
  return {
    ...opts,
    w,
    h,
    fps: Number.isInteger(fpsNum) ? String(fpsNum) : num(fpsNum, 3),
    intensity: clamp(Number(opts.intensity ?? 1), 0, 1),
    seed: Math.round(Number(opts.seed ?? 1)) || 0,
  };
}

let uidCounter = 0;

export function lookChain(id, opts = {}) {
  if (!LOOKS[id]) throw new Error(`Unknown look "${id}". Known: ${Object.keys(LOOKS).join(', ')}`);
  const o = normOpts(opts);
  o.uid = opts.uid != null ? String(opts.uid).replace(/[^A-Za-z0-9_]/g, '') : String(++uidCounter);
  const chain = build(id, o);
  if (o.intensity >= 1) return chain;
  // intensity < 1: cross-mix the look over the untouched source
  const a = `[lk${o.uid}i0]`;
  const b = `[lk${o.uid}i1]`;
  const c = `[lk${o.uid}i2]`;
  return `${END},split${a}${b};${b}${chain}${c};${c}${a}blend=all_mode=normal:all_opacity=${num(o.intensity, 3)},${END}`;
}

const bare = (l) => String(l).replace(/^\[|\]$/g, '');

export function lookGraph(id, opts = {}) {
  // No look in this pack needs external inputs (patterns/palettes are generated in-graph),
  // so `inputs` is always empty and firstExtraInputIndex is unused.
  const chain = lookChain(id, opts);
  return {
    inputs: [],
    graph: (inLabel, outLabel, _firstExtraInputIndex = 1) => `[${bare(inLabel)}]${chain}[${bare(outLabel)}]`,
  };
}

export function listLooks() {
  return Object.values(LOOKS).map(({ id, label, description, tags, heavy }) => ({ id, label, description, tags: [...tags], heavy }));
}

export const DEFAULT_TREATMENT_ORDER = [
  'pixelate', 'infrared', 'thermal', 'halftone', 'chrome', 'gameboy', 'sketch', 'phosphor', 'blueprint', 'bit1', 'glitch', 'kaleido',
];
