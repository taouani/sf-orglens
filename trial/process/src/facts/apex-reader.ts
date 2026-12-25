/**
 * The reader of Apex of the engine, loaded once for the process. Its grammar loads without blocking, so the module
 * waits for it here, and the facts can stay a plain function.
 */
import { loadApexReader } from '../../../../packages/engine/src/extraction/apex-reader.ts';

export const APEX_READER = await loadApexReader();
