import { useEffect, useMemo, useRef, useState } from 'react';
import { buildComparison } from '../core/compare';
import { formatTime } from '../core/format';
import { loadOverlayFonts } from '../overlay/fonts';
import { Page } from '../ui/parts/Page';
import { finishOf, fromVideoEdit, isSameFootage, newEdit, planEdit, toVideoEdit, type Edit } from './edit';
import { ExportStep } from './ExportStep';
import { cleanUpExports } from './exportFiles';
import { buildFilm, type Film, type FilmInput } from './film';
import { footageProblem, openFootage, type Footage } from './footage';
import { FileButton, ImportStep, useFileDrop } from './ImportStep';
import { CancelledError, startSearch } from './jobs';
import { Options, Preview } from './PreviewStep';
import { SyncStep, type SearchState } from './SyncStep';
import './studio.css';
import type { StudioProps } from './types';

interface Project {
  footage: Footage;
  edit: Edit;
}

/** The screen's own colours, so the search looks for exactly what the app showed. */
function flashColors() {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => {
    const value = style.getPropertyValue(name).trim();
    return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  };
  return { start: read('--go', '#2fd566'), finish: read('--finish', '#ff5cb8') };
}

export function Studio({ run, pastRuns, showName, videoEdit, onSaveVideoEdit, onClose }: StudioProps) {
  const [project, setProject] = useState<Project | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState<SearchState>({ state: 'off' });
  const previewSection = useRef<HTMLElement>(null);
  const latestPick = useRef(0);

  useEffect(() => {
    let gone = false;
    loadOverlayFonts().then(
      () => gone || setFontsReady(true),
      () => gone || setProblem('The overlay’s fonts didn’t load. Reload the page.'),
    );
    return () => {
      gone = true;
    };
  }, []);

  // Videos from earlier visits have long since reached Downloads.
  useEffect(() => {
    let again: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    cleanUpExports().then(
      (inUse) => {
        // Chrome can keep a page that was just left, and its files, for a few seconds.
        if (inUse > 0 && !gone) again = setTimeout(() => void cleanUpExports().catch(() => {}), 5000);
      },
      () => {},
    );
    return () => {
      gone = true;
      clearTimeout(again);
    };
  }, []);

  const pick = async (file: File) => {
    const mine = ++latestPick.current;
    setOpening(true);
    setProblem(null);
    try {
      const footage = await openFootage(file);
      if (mine !== latestPick.current) return footage.close();
      const saved = videoEdit && isSameFootage(videoEdit, file) ? videoEdit : null;
      setSearch({ state: 'off' });
      setProject({ footage, edit: saved ? fromVideoEdit(saved, run, footage) : newEdit(footage, run) });
    } catch (error) {
      if (mine === latestPick.current) setProblem(footageProblem(error));
    } finally {
      if (mine === latestPick.current) setOpening(false);
    }
  };
  const dropping = useFileDrop((file) => void pick(file), !exporting && !opening);

  const footage = project?.footage ?? null;
  useEffect(() => {
    if (!footage) return;
    return () => {
      // Components below stop using the clip in their own clean-up, which runs in the same pass.
      setTimeout(() => footage.close(), 0);
    };
  }, [footage]);

  const change = (changes: Partial<Edit>) => {
    if (!project) return;
    const edit = { ...project.edit, ...changes };
    setProject({ ...project, edit });
    onSaveVideoEdit(toVideoEdit(edit, run, project.footage, project.footage.file, Date.now()));
  };

  // Look for the start and finish colours, but only while a mark is still a guess.
  const runMs = finishOf(run);
  const anyGuess = project !== null && (project.edit.startGuessed || project.edit.finishGuessed);
  useEffect(() => {
    if (!footage || !anyGuess) return;
    setSearch({ state: 'looking', share: 0 });
    const job = startSearch({ file: footage.file, runMs, colors: flashColors() }, (share) => setSearch({ state: 'looking', share }));
    job.result.then(
      (found) => {
        setSearch({ state: found ? 'found' : 'nothing' });
        if (!found) return;
        setProject((p) => {
          if (!p || p.footage !== footage) return p;
          return {
            ...p,
            edit: {
              ...p.edit,
              ...(p.edit.startGuessed && { startMs: found.startMs }),
              ...(p.edit.finishGuessed && { finishMs: found.finishMs }),
            },
          };
        });
      },
      (error: unknown) => {
        if (!(error instanceof CancelledError)) setSearch({ state: 'nothing' });
      },
    );
    return () => {
      job.cancel();
      setSearch({ state: 'off' });
    };
  }, [footage, anyGuess, runMs]);

  const comparison = useMemo(() => buildComparison(run.recipe, pastRuns), [run, pastRuns]);
  const plan = useMemo(() => project && planEdit(project.edit, run, project.footage), [project, run]);
  const { input, film, filmProblem } = useMemo((): { input: FilmInput | null; film: Film | null; filmProblem: string | null } => {
    if (!plan || !footage || plan.problems.length > 0) return { input: null, film: null, filmProblem: null };
    const { layout, sync, trimStartMs, trimEndMs, playbackRate, finalCard } = plan;
    const input: FilmInput = {
      run,
      comparison,
      showName,
      footageDurationMs: footage.durationMs,
      settings: { layout, sync, trimStartMs, trimEndMs, playbackRate, finalCard },
    };
    try {
      return { input, film: buildFilm(input), filmProblem: null };
    } catch (error) {
      return { input: null, film: null, filmProblem: error instanceof Error ? error.message : 'These settings don’t make a video.' };
    }
  }, [plan, footage, run, comparison, showName]);

  return (
    <Page>
      <div className="studio" data-dropping={dropping || undefined}>
        <p className="studio-back" inert={exporting}>
          <button type="button" className="link" onClick={onClose}>
            Back to results
          </button>
        </p>
        <header className="title-block">
          <p className="category">Edit video</p>
          <h1>{run.recipe.title}</h1>
          <p className="lead">Final time {formatTime(runMs, { tenths: true })}</p>
        </header>

        {!project && (
          <ImportStep
            busy={opening}
            problem={problem}
            lastFile={videoEdit?.footage?.name ?? null}
            onFile={(file) => void pick(file)}
          />
        )}

        {project && footage && plan && (
          <>
            <div className="clip" inert={exporting}>
              <p>
                <strong>{footage.file.name}</strong>
                <span className="muted">
                  {formatTime(footage.durationMs)} · {footage.width} × {footage.height}
                  {footage.hdr && ' · HDR, exported as normal colour'}
                </span>
              </p>
              <FileButton className="btn small" disabled={opening} onFile={(file) => void pick(file)}>
                {opening ? 'Opening…' : 'Use another file'}
              </FileButton>
            </div>
            {problem && (
              <p className="problem error" role="alert">
                {problem}
              </p>
            )}
            <div inert={exporting}>
              <SyncStep
                run={run}
                footage={footage}
                edit={project.edit}
                plan={plan}
                search={search}
                onChange={change}
                onError={setProblem}
                onLinedUp={() => previewSection.current?.scrollIntoView({ behavior: 'smooth' })}
              />
            </div>
            <section ref={previewSection} aria-labelledby="preview-title">
              <h2 id="preview-title">Check and export</h2>
              {film && input && fontsReady ? (
                <div className={`preview-grid ${film.layout === 'wide' ? 'wide' : 'tall'}`}>
                  <Preview footage={footage} film={film} onError={setProblem} paused={exporting} />
                  <div className="preview-side">
                    <div inert={exporting}>
                      <Options footage={footage} edit={project.edit} plan={plan} onChange={change} />
                    </div>
                    <ExportStep
                      run={run}
                      footage={footage.file}
                      film={input}
                      sound={plan.sound}
                      guessed={anyGuess}
                      exporting={exporting}
                      onExporting={setExporting}
                    />
                  </div>
                </div>
              ) : (
                <p className={filmProblem ? 'problem error' : 'muted'}>
                  {filmProblem ?? (plan.problems.length > 0 ? 'Fix the marks above to see the video.' : 'Loading…')}
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </Page>
  );
}
