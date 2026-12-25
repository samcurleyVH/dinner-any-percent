import type { Run } from '../core/types';
import type { VideoEdit } from '../store/types';

/** What the video studio gets. The route is #/studio/<run id>. */
export interface StudioProps {
  /** Always finished. */
  run: Run;
  /** Earlier runs in the same mode. Pass these to buildComparison(run.recipe, pastRuns). */
  pastRuns: Run[];
  showName: string;
  /** Saved settings for this run, or null the first time. */
  videoEdit: VideoEdit | null;
  /** Saves at once. Fine to call on every change. */
  onSaveVideoEdit: (edit: VideoEdit) => void;
  /** Back to the run's results. */
  onClose: () => void;
}
