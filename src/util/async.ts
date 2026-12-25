// SPDX-License-Identifier: MIT
/** Zero-delay macrotask yield (MessageChannel), so the UI can repaint between frames. */
const pending: Array<() => void> = [];
let channel: MessageChannel | null = null;

function ensureChannel(): MessageChannel {
  if (!channel) {
    channel = new MessageChannel();
    channel.port1.onmessage = () => {
      const resolve = pending.shift();
      resolve?.();
    };
  }
  return channel;
}

export function yieldToMain(): Promise<void> {
  const ch = ensureChannel();
  return new Promise((resolve) => {
    pending.push(resolve);
    ch.port2.postMessage(null);
  });
}

/** Gives the browser a chance to paint, but never stalls a hidden tab for long. */
export function yieldForPaint(maxWaitMs = 34): Promise<void> {
  if (typeof document !== 'undefined' && document.hidden) return yieldToMain();
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      resolve();
    };
    requestAnimationFrame(() => finish());
    setTimeout(finish, maxWaitMs);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '–';
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
