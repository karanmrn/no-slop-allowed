// Playbooks — when a creator loves a film, the way it was made is saved and can be run again on any
// other product: film type, the reference format it was modelled on, the look, the camera grammar,
// the shape of the script, the voice, the ending. The method is kept; nothing about the old product is.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, ensureDir, readJson, writeJson, slug } from './util.js';

export const PLAYBOOK_DIR = path.join(ROOT, 'playbooks');

export function listPlaybooks() {
  if (!fs.existsSync(PLAYBOOK_DIR)) return [];
  return fs.readdirSync(PLAYBOOK_DIR).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(PLAYBOOK_DIR, f))).filter(Boolean)
    .map((p) => ({ name: p.name, slug: p.slug, type: p.type, format: p.reference?.format || p.format || '', from: p.from?.title || '', savedAt: p.savedAt, look: String(p.treatment?.look || '').slice(0, 140) }))
    .sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
}

export function loadPlaybook(name) {
  const s = slug(String(name || '')); if (!s) return null;
  const exact = readJson(path.join(PLAYBOOK_DIR, `${s}.json`)); if (exact) return exact;
  const f = fs.existsSync(PLAYBOOK_DIR) ? fs.readdirSync(PLAYBOOK_DIR).find((x) => x.startsWith(s)) : null;
  return f ? readJson(path.join(PLAYBOOK_DIR, f)) : null;
}

/** Save the way a finished run was made. `run` is a pipeline Run; → the saved playbook. */
export function savePlaybook(run, name) {
  const x = run.x || {}; const p = run.p; const it = x.intake || {}; const ref = x.ref || null; const tr = x.treatment || {};
  const launch = tr.launch || null;
  const title = String(name || '').trim() || `${it.editType || 'film'} — ${String(tr.concept || p.title || 'untitled').split(/[.:—]/)[0].trim().slice(0, 48)}`;
  const s = slug(title).slice(0, 60) || `playbook-${Date.now()}`;
  const best = [...(x.reviews || [])].sort((a, b) => b.average - a.average)[0] || null;
  const end = (x.shots || []).find((sh) => sh.beat === 'end-card')?.layers?.find((l) => l.template === 'end-card' || l.template === 'canvas-film');
  const pb = {
    name: title, slug: s, savedAt: new Date().toISOString(), schema: 'cut36.playbook/v1',
    from: { project: p.id, title: p.title, review: best ? { average: best.average, scores: best.scores } : null },
    type: it.editType || null, format: it.format || null, style: x.style || null,
    reference: ref ? { id: ref.id, title: ref.title, url: ref.url || ref.source || null, format: ref.analysis?.format?.name || null, mechanic: ref.analysis?.format?.mechanic || null, pace: ref.analysis?.pacing?.median || null } : null,
    treatment: { concept_shape: launch?.structure || tr.note || null, look: tr.look || launch?.look || null, world_kind: launch?.world || null, camera: (launch?.shots || []).map((sh) => sh.camera).filter(Boolean).slice(0, 12), handovers: (launch?.shots || []).map((sh) => sh.handover).filter(Boolean).slice(0, 12), motion_look: x.canvas?.look || null, plays: (x.canvas?.sections || []).map((sec) => sec.play) },
    script: x.script ? { roles: (x.script.beats || []).map((b) => b.role), words: (x.script.beats || []).reduce((n, b) => n + String(b.line || '').split(/\s+/).length, 0), voice: x.script.voice || null } : null,
    voiced: !!x.voice, seconds: Math.round((x.shots || []).reduce((n, sh) => n + (sh.dur || 0), 0)),
    shots: (x.shots || []).length, ending: end?.props?.variant || (end?.template === 'canvas-film' ? 'canvas end' : null), music: x.music?.prompt || x.musicFile?.prompt || null,
  };
  ensureDir(PLAYBOOK_DIR); writeJson(path.join(PLAYBOOK_DIR, `${s}.json`), pb);
  return pb;
}

/** The paragraph a playbook adds to a new brief. */
export function playbookDirection(pb) {
  const t = pb.treatment || {};
  return [
    `PLAYBOOK “${pb.name}” (the creator loved a film made this way — make this one by the same method, for THIS product; keep the method, take nothing else from the old film):`,
    pb.type ? `- Film type: ${pb.type}${pb.format ? ` (${pb.format})` : ''}; about ${pb.seconds || 25} seconds in ${pb.shots || 9} shots${pb.voiced ? ', voiced' : ', no voiceover'}.` : '',
    pb.reference?.format ? `- Modelled on the format “${pb.reference.format}”${pb.reference.mechanic ? `: ${pb.reference.mechanic}` : ''}.` : '',
    t.concept_shape ? `- Shape of the idea: ${t.concept_shape}` : '',
    t.look ? `- Look: ${t.look}` : '',
    t.camera?.length ? `- Camera grammar, shot by shot: ${t.camera.join(' | ')}` : '',
    t.handovers?.length ? `- Handovers between shots: ${t.handovers.slice(0, 8).join(' | ')}` : '',
    t.motion_look ? `- Motion-graphics look: ${t.motion_look}; plays in order: ${(t.plays || []).join(' → ')}` : '',
    pb.script?.roles?.length ? `- Script shape: ${pb.script.roles.join(' → ')} in about ${pb.script.words} words${pb.script.voice ? `, voice ${pb.script.voice}` : ''}.` : '',
    pb.ending ? `- Ending: ${pb.ending}.` : '',
    pb.music ? `- Music: ${pb.music}` : '',
  ].filter(Boolean).join('\n');
}
