/**
 * The `api` layer: the only layer clients see.
 *
 * It may import from every other layer. No other layer may import from it.
 *
 * A name is exported here once a client uses it, not before. Every export is
 * a contract, recorded in `test/golden/api-surface.json`. Component keys and
 * the reference vocabulary of `core` are exported with the first command
 * that takes or returns them.
 */
export { engineVersion } from '../core/version.ts';

export { EngineError, ERROR_CODES, isEngineError } from '../core/errors.ts';
export type { EngineErrorJson, EngineErrorOptions, ErrorCode, JsonValue } from '../core/errors.ts';

export { initWorkspace, openWorkspace } from './workspace.ts';
export type {
  InitOptions,
  InitResult,
  SnapshotOptions,
  SnapshotSummary,
  SourceInput,
  SourceLink,
  SourceStatus,
  StoreMigration,
  StoreStatus,
  UnfinishedSnapshot,
  Workspace,
  WorkspaceLocator,
  WorkspaceOptions,
  WorkspaceStatus,
} from './workspace.ts';
export type { GitSource, OrgSource, SandboxSource, SourceDeclaration } from '../core/config/config.ts';

export type {
  CoverageReport,
  DescriptionsReport,
  ListedSnapshot,
  ObjectListReport,
  SnapshotInfo,
  SnapshotIssue,
  SnapshotList,
  SnapshotReport,
  TypeCoverage,
} from './snapshot.ts';
export type {
  DatabaseSize,
  RemovalProblem,
  RemovalProgress,
  SnapshotRemoval,
  SnapshotRemovalQuery,
  SourceAfterRemoval,
} from './removal.ts';
export type { AnalysisReport, CrossCheckReport, OriginReport, TextsReport } from './analysis.ts';
export type { DefinitionsFrom } from '../store/analysis.ts';
export type {
  CrossCheck,
  CrossCheckPair,
  NotListedPair,
  NotListedType,
  NotReportedReason,
} from '../engines/cross-check.ts';
export type { ImpactQuery, ImpactReport, ImpactReportComponent, ImpactReportResult, NewerVersion } from './impact.ts';
export type {
  ImpactComponent,
  ImpactGap,
  ImpactGaps,
  ImpactResult,
  ImpactStep,
  ImpactUnresolved,
  NotListedComponent,
} from '../engines/impact.ts';
export type { OutOfReach } from './out-of-reach.ts';
export type { HiddenCode } from '../engines/warnings.ts';
export type {
  CompareQuery,
  CompareSide,
  ComparedSnapshot,
  ComparisonAccess,
  ComparisonComponent,
  ComparisonDifference,
  ComparisonNotRead,
  ComparisonReport,
} from './compare.ts';
export type { ChangeImpact, ChangesQuery, ChangesReport } from './changes.ts';
export type { AccessQuery, AccessReport } from './access.ts';
export type {
  AccessCode,
  AccessGrant,
  AccessHolder,
  AccessMuted,
  AccessNamed,
  AccessThroughGroup,
  AccessWithoutGrant,
} from '../engines/access.ts';
export { GRANTED_TYPES } from '../engines/access.ts';
export type { AccessGrantChange, AccessGroupChange, AccessHolderChange } from '../engines/access-changes.ts';
export type { ShownComponent, ShowQuery, ShowReport } from './show.ts';
export type { ListQuery, ListReport } from './list.ts';
export type {
  NotShown,
  NotShownReason,
  ShownAttributes,
  ShownElement,
  ShownItem,
  ShownSection,
} from '../engines/view.ts';
export { CONFIDENCE_TIERS } from '../core/references.ts';
export { VERDICTS } from '../engines/rules.ts';
export type { ImpactChange, Verdict } from '../engines/rules.ts';
export type { ConfidenceTier } from '../core/references.ts';
export type { SnapshotProgress } from './org-snapshot.ts';
export type { GitCheck, OrgCheck, SourceCheck } from './check.ts';

export { doctor } from './doctor.ts';
export type { DoctorCheck, DoctorReport } from './doctor.ts';
