/**
 * The research pass step's eval gate (`.context/research-passes.md`, "How the switch stays off";
 * ADR-0066, plan "Evals and the gate", ADR-0083, ADR-0087): why the step may not run or be switched
 * on, whatever the settings, until its evals meet their bars: `eval:research`'s (no regression against
 * research's baseline) and the `update` step's. The cards' bars (the `context` step's) are the card
 * gate's (`cardGate.ts`), which keeps a pass's cards from readers and holds nothing here (the owner,
 * 2026-11-28).
 *
 * Open (null) since 2026-12-02: the owner opened it once the update bars were met (ADR-0087,
 * `.context/eval-baselines.md`, "Update bars, 2026-12-01"). Nothing runs until the owner enables the
 * `research_pass` job on the Jobs page, which also needs the Tavily key. Setting a reason here again
 * closes the step: enabling the job is refused, the publish gate holds nothing for it, and editors'
 * passes are refused. A module of its own, so a test can close the gate (`vi.mock`) and nothing at
 * run time can.
 */
export const PASS_EVAL_GATE: string | null = null
