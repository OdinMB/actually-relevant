/**
 * The card gate (`.context/research-passes.md`, "The cards a pass writes" and "How the switch stays
 * off"; ADR-0083, ADR-0087's amendment of 2026-12-02): until the cards' own evals (the `context`
 * step's bars, `.context/model-eval.md`) meet their bars, readers see none of the cards a research
 * pass wrote, whatever the settings, and a pass builds none (`PassDeps.cardGate`, set from this by
 * `productionPassDeps`): no money is spent on cards that do not work yet (the owner, 2026-12-02).
 * Research passes' gate (`researchPassGate.ts`) does not wait for it (the owner, 2026-11-28): a pass
 * runs while this is closed, with its article and no cards. It holds back no context run's cards and
 * no switch. The change that opens the cards to readers sets it to null, and passes build cards again,
 * the owed ones first (`PassInput.cardsOwed`); a module of its own, so a test can open it (`vi.mock`)
 * and nothing at run time can. The eval's `context` step builds cards whatever its value.
 */
export const CARD_EVAL_GATE: string | null =
  'their evals have not yet met their bars, and the owner opens them to readers once they do (.context/research-passes.md, "The cards a pass writes")'
