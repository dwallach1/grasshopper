import extras from '../../../components/v2/lot/__fixtures__/lot-extras-2026-12-14.json';
import mind from '../../../components/v2/mind/__fixtures__/mind-2026-12-14.json';
import tide from '../../../components/v2/tide/__fixtures__/tide-history-2026-12-14.json';
import type { V2Bases } from './project';

/**
 * The stored fixtures for server code that can afford to bundle them (Next
 * pages and route handlers). The Worker reads the same files from its assets
 * at /v2-base/{tide,mind,extras}.json (copied by scripts/build-public-desk.sh).
 */
export const FIXTURE_BASES: V2Bases = { tide, mind, extras };
