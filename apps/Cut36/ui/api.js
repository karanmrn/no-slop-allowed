// The only module that talks to the network. Everything else calls `api.*`.
// With ?mock=<scenario> the whole layer is replaced by ui/mock.js (same interface).

const qs = new URLSearchParams(location.search);
export const mockScenario = qs.get('mock');

async function j(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try { const d = await res.json(); if (d && d.error) msg = d.error; } catch { /* not json */ }
    throw new Error(msg);
  }
  return res.json();
}

const real = {
  preset: null,
  bootstrap: () => j('GET', '/api/bootstrap'),
  library: () => j('GET', '/api/library'),
  createProject: (body) => j('POST', '/api/projects', body),
  getProject: (id) => j('GET', `/api/projects/${encodeURIComponent(id)}`),
  message: (id, body) => j('POST', `/api/projects/${encodeURIComponent(id)}/messages`, body),
  answer: (id, body) => j('POST', `/api/projects/${encodeURIComponent(id)}/answers`, body),
  stop: (id) => j('POST', `/api/projects/${encodeURIComponent(id)}/stop`),
  savePlaybook: (id, name) => j('POST', `/api/projects/${encodeURIComponent(id)}/playbook`, { name }),
  rename: (id, title) => j('PATCH', `/api/projects/${encodeURIComponent(id)}`, { title }),
  remove: (id) => j('DELETE', `/api/projects/${encodeURIComponent(id)}`),
  setConnector: (id, enabled) => j('POST', `/api/connectors/${encodeURIComponent(id)}`, { enabled }),
  setSettings: (patch) => j('POST', '/api/settings', patch),

  /** Raw-body upload with progress. Resolves to an Upload. */
  upload(file, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/uploads');
      xhr.setRequestHeader('x-filename', encodeURIComponent(file.name));
      xhr.setRequestHeader('content-type', file.type || 'application/octet-stream');
      xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) { try { resolve(JSON.parse(xhr.responseText)); } catch (e) { reject(e); } }
        else reject(new Error(`Upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error('Upload failed — is the server running?'));
      xhr.send(file);
    });
  },

  /**
   * Subscribe to a project's events. The server does not replay history, so whenever the stream
   * comes back after a drop we call onResync() and the caller refetches the project.
   * Returns an unsubscribe function.
   */
  subscribe(id, onEvent, onResync, onState) {
    let es = null; let closed = false; let dropped = false; let timer = null; let delay = 800;
    const open = () => {
      if (closed) return;
      es = new EventSource(`/api/projects/${encodeURIComponent(id)}/events`);
      es.onopen = () => { delay = 800; if (dropped) { dropped = false; onResync && onResync(); } onState && onState('live'); };
      es.onmessage = (m) => { let ev; try { ev = JSON.parse(m.data); } catch { return; } if (ev && ev.type !== 'ping') onEvent(ev); };
      es.onerror = () => {
        dropped = true; onState && onState('reconnecting');
        if (es.readyState === 2) { es.close(); clearTimeout(timer); timer = setTimeout(open, delay); delay = Math.min(delay * 2, 8000); }
      };
    };
    open();
    return () => { closed = true; clearTimeout(timer); if (es) es.close(); };
  },
};

export async function loadApi() {
  if (!mockScenario) return real;
  const { createMock } = await import('./mock.js');
  return createMock(mockScenario, qs);
}
