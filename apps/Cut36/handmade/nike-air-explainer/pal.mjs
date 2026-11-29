// pal.mjs — colours sampled from the reference reel (720p encode, quantised), plus the few the shoe needs.
import { hex } from './pix.mjs';
const P = {
  // stage
  bg: '#050D30', bgLo: '#020929', bgHi: '#0A1338',
  // type and outlines
  ink: '#170927', inkNavy: '#080727', black: '#07030F', white: '#FDFDFA',
  // HUD yellow
  chip: '#FDC935', chipHi: '#FFE694', chipLo: '#D99818', chipDeep: '#985800',
  maroon: '#681627', teal: '#034857', tealTab: '#2FA6A0', red: '#DB4316', redHi: '#F0633A', redDeep: '#8E2410',
  panel: '#211F3C', panelHi: '#2C2A4C', barOff: '#383557', barOffHi: '#444676', barOn: '#F8FAFE', barOnLo: '#B4BCD9', barGold: '#FDC935', barGoldLo: '#B88917', barGoldOff: '#7E5A12',
  lcd: '#97EBC5', lcdHi: '#B4F6D6', lcdGhost: '#79D3A8', lcdInk: '#041838', button: '#353555', buttonHi: '#4A4A72',
  // plaque
  cream: '#FCF2D9', creamHi: '#FEFDF9', creamLo: '#F0E2BC', gold: '#D8AE39', goldHi: '#FDE399', goldLo: '#9C6827', goldDeep: '#562C17', shadow: '#0B0624',
  subBorder: '#A76B27', subDeep: '#673F2A',
  label: '#FCF6E7', tabOrange: '#F19E5E', tabBlue: '#6A99FB', tabRed: '#DB4316', tabYellow: '#FDC935', lead: '#FFEBC5',
  // scene prop browns (their wall, our track)
  br0: '#E0A04A', br1: '#D2893E', br2: '#8A4D28', br3: '#5E3024', br4: '#432224', br5: '#1A1024',
  // sign
  signHi: '#FDE798', sign: '#FCCE47', signLo: '#D69E1C', signDeep: '#7E6621', signDark: '#583C05', signNavy: '#0B1239', signNavyHi: '#1C2558', signCream: '#FAFCE7',
  // shoe: red body in three tones, as their yellow body
  r0: '#FFB9A6', r1: '#FC7966', r2: '#F0493A', r3: '#C42B2B', r4: '#8C1C2C', r5: '#521326',
  // midsole cream and metal-style lavender greys
  m0: '#FEFDF9', m1: '#F4EAD2', m2: '#D9CBB0', m3: '#A8987F', foam: '#EAD9B4',
  g0: '#F7F9FD', g1: '#C9D0E6', g2: '#9AA4C2', g3: '#687499', g4: '#5B5B84', g5: '#3C3B5D', g6: '#2E3557', g7: '#25293B', g8: '#141935',
  // air unit blues
  b0: '#E8F2FF', b1: '#A8C7FC', b2: '#6A99FB', b3: '#3F6BD8', b4: '#27459E', b5: '#16245E',
  // skin (three tones) and sock
  s0: '#F2B08A', s1: '#D98A62', s2: '#A85E44', s3: '#6E3A33',
  // sparks
  spark: '#F19E5E', sparkHi: '#FFE694',
};
export const C = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, hex(v)]));
export const HEX = P;
