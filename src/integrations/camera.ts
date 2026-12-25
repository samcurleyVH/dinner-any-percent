import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraState = 'starting' | 'live' | 'blocked' | 'missing' | 'lost';

/** The camera, plus which ones there are. An iPhone nearby shows up in this list by itself. */
export function useCamera() {
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>('starting');
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState(localStorage.getItem('camera') ?? '');
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let gone = false;
    let again: ReturnType<typeof setTimeout> | undefined;
    const list = async () => { const all = await navigator.mediaDevices.enumerateDevices(); if (!gone) setCameras(all.filter((d) => d.kind === 'videoinput' && d.deviceId)); };
    const retry = () => { again = setTimeout(() => setTries((n) => n + 1), 2000); };
    (async () => {
      const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
      let next: MediaStream;
      try {
        // "ideal" falls back to another camera when the chosen one is not around.
        next = await navigator.mediaDevices.getUserMedia({ video: { ...size, ...(cameraId && { deviceId: { ideal: cameraId } }) } });
      } catch (error) {
        if (gone) return;
        const blocked = error instanceof DOMException && error.name === 'NotAllowedError';
        setState(blocked ? 'blocked' : 'missing');
        if (!blocked) retry();
        return;
      }
      if (gone) return next.getTracks().forEach((t) => t.stop());
      stream.current = next;
      const element = document.createElement('video');
      element.muted = true;
      element.playsInline = true;
      element.srcObject = next;
      video.current = element;
      next.getVideoTracks()[0]!.onended = () => { if (!gone) { setState('lost'); retry(); } };
      await element.play().catch(() => {});
      if (gone) return;
      setState('live');
      await list();
    })();
    const onChange = () => void list();
    navigator.mediaDevices.addEventListener('devicechange', onChange);
    return () => {
      gone = true;
      clearTimeout(again);
      navigator.mediaDevices.removeEventListener('devicechange', onChange);
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
      video.current = null;
    };
  }, [cameraId, tries]);

  const choose = useCallback((id: string) => { localStorage.setItem('camera', id); setCameraId(id); }, []);
  // eslint-disable-next-line react/refs -- setCameras re-renders once the new stream is up, so this catches up
  const current = stream.current?.getVideoTracks()[0]?.getSettings().deviceId ?? cameraId;
  return { video, state, cameras, current, choose, retry: () => setTries((n) => n + 1) };
}

/** Steady even when the tab is in the background, where Chrome slows normal timers down. */
export function steadyTimer(everyMs: number, tick: () => void): () => void {
  const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${everyMs})`], { type: 'text/javascript' }));
  const worker = new Worker(url);
  worker.onmessage = tick;
  return () => { worker.terminate(); URL.revokeObjectURL(url); };
}

const FRAME_W = 960, FRAME_H = 540;
const canvas = new OffscreenCanvas(FRAME_W, FRAME_H);

/** One small picture, cropped to widescreen. Null while the camera has nothing to show. */
export async function snap(video: HTMLVideoElement | null): Promise<Blob | null> {
  if (!video || video.readyState < 2 || !video.videoWidth) return null;
  const scale = Math.max(FRAME_W / video.videoWidth, FRAME_H / video.videoHeight);
  const w = FRAME_W / scale, h = FRAME_H / scale;
  canvas.getContext('2d')!.drawImage(video, (video.videoWidth - w) / 2, (video.videoHeight - h) / 2, w, h, 0, 0, FRAME_W, FRAME_H);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 });
}
