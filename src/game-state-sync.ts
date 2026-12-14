const GAME_SESSION_KEY = 'logotree.previewGameSession.homesPreview.v1';
const GAME_STATE_API = '/phaser2/flight-league-preview-20261213-homes/api/state';

function getSessionId(): string {
  try {
    let id = localStorage.getItem(GAME_SESSION_KEY) || '';
    if (!/^[a-f0-9-]{36}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(GAME_SESSION_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

const sessionId = getSessionId();

export async function loadPreviewGameState(): Promise<Record<string, unknown> | null> {
  if (!sessionId) return null;
  try {
    const response = await fetch(`${GAME_STATE_API}/${sessionId}`, { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) return null;
    const result = await response.json() as { state?: Record<string, unknown> | null };
    return result.state && typeof result.state === 'object' ? result.state : null;
  } catch {
    return null;
  }
}

export function savePreviewGameState(patch: Record<string, unknown>): void {
  if (!sessionId) return;
  void fetch(`${GAME_STATE_API}/${sessionId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    keepalive: true,
    body: JSON.stringify({ ...patch, savedAt: Date.now() }),
  }).catch(() => undefined);
}
