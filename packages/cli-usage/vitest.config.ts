import { shared } from "@george43g/vitest-config/vitest.shared";

/**
 * The preset as-is, so the package target (80/70/70/70) is the gate from the
 * first commit here. No `withCoverageFloor()`: the package arrived with its
 * tests and has no coverage debt.
 */
export default shared;
