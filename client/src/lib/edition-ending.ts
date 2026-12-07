/**
 * The words that close the daily edition on Discover: a small title and one
 * short line. "Up to date" is a claim, so it is only made when the edition has
 * finished loading and everything in it was reached.
 */
export function editionEnding(a: { startingOut: boolean; settled: boolean; someUnreached: boolean }): { title: string; line: string } {
  if (a.startingOut) return { title: "Your edition ends here", line: "Rebuilt each morning from what you choose." };
  if (!a.settled) return { title: "Still gathering", line: "The last of today's edition is on its way." };
  if (a.someUnreached) return { title: "That's what we could reach", line: "The rest is tried again when you come back." };
  return { title: "You're up to date", line: "Next edition tomorrow morning." };
}
