import { useEffect, useState } from 'react';
import { renderClip } from '../clip/render';
import { clock, finalMs, isFinished } from '../core/run';
import type { Look, Run } from '../core/types';
import { go, LookToggle, type Shared } from './App';
import { tweets } from './tweets';

export function ClipScreen({ run, runs, remove, look, setLook }: Shared & { run: Run }) {
  const [clips, setClips] = useState<Partial<Record<Look, string>>>({});
  const [share, setShare] = useState(0);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState(-1);
  const url = clips[look];

  useEffect(() => {
    if (url || !isFinished(run)) return;
    const stop = new AbortController();
    // eslint-disable-next-line react/set-state-in-effect -- a new clip starts its progress over
    setShare(0);
    setProblem('');
    renderClip(run, runs, look, setShare, stop.signal).then(
      (blob) => { if (!stop.signal.aborted) setClips((old) => ({ ...old, [look]: URL.createObjectURL(blob) })); },
      (error: unknown) => { if (!stop.signal.aborted) { console.error(error); setProblem(error instanceof Error ? error.message : 'The clip failed.'); } },
    );
    return () => stop.abort();
    // Other runs changing must not restart a clip that is being made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look, url, run]);

  if (!isFinished(run)) return <main><a href={`#/record/${run.id}`}>This run isn’t finished. Go back to it.</a></main>;
  const time = clock(finalMs(run)!);
  const copy = async (text: string, i: number) => { await navigator.clipboard.writeText(text); setCopied(i); };
  return (
    <main>
      <nav><a href="#/">All recipes</a><button type="button" onClick={() => { if (confirm('Delete this run and its footage?')) void remove(run).then(() => go('/')); }}>Delete run</button></nav>
      <h1>{run.recipe.title} in {time}</h1>
      <div className="clip">
        {url ? <video src={url} controls autoPlay loop playsInline />
          : problem ? <p className="problem">{problem}</p>
          : <div className="making"><p>Making it worse... {Math.round(share * 100)}%</p><progress value={share} /></div>}
      </div>
      <div className="controls">
        <a className={`big ${url ? '' : 'off'}`} href={url} download={`${run.recipe.id}-${time.replaceAll(':', '-')}-${look}.mp4`}>Save clip</a>
        <LookToggle look={look} setLook={setLook} />
      </div>
      <div className="row"><h2>Say something</h2><a href="https://x.com/compose/post" target="_blank" rel="noreferrer">Open Twitter</a></div>
      <ul className="tweets">
        {tweets(run, runs).map((text, i) => <li key={text}><p>{text}</p><button type="button" onClick={() => void copy(text, i)}>{copied === i ? 'Copied' : 'Copy'}</button></li>)}
      </ul>
    </main>
  );
}
