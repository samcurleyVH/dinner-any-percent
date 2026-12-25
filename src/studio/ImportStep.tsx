import { useEffect, useEffectEvent, useRef, useState } from 'react';

interface Props {
  busy: boolean;
  problem: string | null;
  /** The file used last time, when there are saved settings for it. */
  lastFile: string | null;
  onFile: (file: File) => void;
}

const ACCEPT = 'video/*,.mov,.mp4,.m4v,.webm,.mkv';

export function ImportStep({ busy, problem, lastFile, onFile }: Props) {
  return (
    <section className="import" aria-label="Pick your timelapse">
      <FileButton className="btn primary huge" onFile={onFile} disabled={busy}>
        {busy ? 'Opening…' : 'Pick your timelapse'}
      </FileButton>
      <p className="muted">or drop the video anywhere on this page</p>
      {problem && (
        <p className="problem error" role="alert">
          {problem}
        </p>
      )}
      {lastFile && (
        <p className="problem good">
          Last time you used <strong>{lastFile}</strong>. Pick it again and your marks come back.
        </p>
      )}
      <p className="note">
        From an iPhone, AirDrop it to this Mac first. The video stays where it is: nothing is copied or uploaded.
      </p>
    </section>
  );
}

interface FileButtonProps {
  className: string;
  disabled?: boolean;
  onFile: (file: File) => void;
  children: string;
}

export function FileButton({ className, disabled, onFile, children }: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Cleared so that picking the same file again still counts as a change.
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}

/** Takes a file dropped anywhere on the page. Without this, Chrome would open the video and leave the app. */
export function useFileDrop(onFile: (file: File) => void, enabled: boolean): boolean {
  const [over, setOver] = useState(false);
  const receive = useEffectEvent((e: DragEvent) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    if (e.type === 'dragover') {
      e.dataTransfer.dropEffect = enabled ? 'copy' : 'none';
      setOver(enabled);
      return;
    }
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && enabled) onFile(file);
  });
  useEffect(() => {
    const listener = (e: DragEvent) => receive(e);
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setOver(false);
    };
    addEventListener('dragover', listener);
    addEventListener('drop', listener);
    addEventListener('dragleave', leave);
    return () => {
      removeEventListener('dragover', listener);
      removeEventListener('drop', listener);
      removeEventListener('dragleave', leave);
    };
  }, []);
  return over;
}
