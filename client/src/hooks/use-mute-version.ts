import { useEffect, useState } from "react";
import { onMuteChange } from "@/lib/spam-filter";

/** A number that changes whenever what the reader muted changes: a dependency for lists that hide muted things. */
export function useMuteVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => onMuteChange(() => setVersion((v) => v + 1)), []);
  return version;
}
