/**
 * Home's hold after the first wider-network opt-in (lib/first-opt-in.ts):
 * the wider feed waits until the viewer's trust calculation exists. Three
 * states, kept apart (RELAY_REACHABILITY.md): not held, still being worked
 * out, and "we never got to ask": trust sign-in failed, or nothing answered
 * for a long while. A signed-in account whose first calculation is running
 * stays "preparing" however long that takes; that wait is real.
 */
export type TrustHoldState = "none" | "preparing" | "unreachable";

export function holdStateOf(s: { holding: boolean; signInFailed: boolean; signedIn: boolean; waitedLong: boolean }): TrustHoldState {
  if (!s.holding) return "none";
  if (s.signInFailed) return "unreachable";
  if (!s.signedIn && s.waitedLong) return "unreachable";
  return "preparing";
}
