/**
 * The public limit values of the plans: the numbers bandwith.fun/pricing
 * shows that are not prices. FIGURES (./pricing.ts) is built from these, and
 * the app's demo reads them (src/lib/demo/planRows.ts) so the Academy
 * screenshots show what the page says. The app's purchase card says them too
 * (planIncludes, src/lib/planText.ts): they must match the plan_limits rows
 * the server enforces. The amounts stay in ./pricing.ts only:
 * nothing in the app may import that file (src/lib/demo/__tests__/demoPlans.test.ts).
 */
export const LIMITS = {
  /** Bands one Bandleader plan covers. */
  bandleaderBands: 5,
  /** Months of the founding window. */
  foundingMonths: 3,
  trialDays: 14,
  free: { clientEvents: 1, admins: 1, storage: '1 GB', chartDays: 30, bandsAsAdmin: 2 },
  /** Pro, and Bandleader on every band it covers. */
  pro: { admins: 3, storage: '10 GB' },
} as const;
