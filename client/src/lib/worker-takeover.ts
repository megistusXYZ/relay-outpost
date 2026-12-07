/**
 * Is a service worker taking control of this page an update?
 *
 * On a first visit the page loads with no worker; the first one installs and
 * claims the page, which fires `controllerchange`. That is the app becoming
 * current, not a new version: reloading for it threw a first-time visitor's
 * page away a minute after they arrived, in the middle of creating an account.
 *
 * Only a worker replacing another worker is an update. The answer is kept per
 * page: after the first worker has claimed it, the next takeover is a real one.
 */
export function takeoverWatcher(controlledAtBoot: boolean): () => boolean {
  let controlled = controlledAtBoot;
  return () => {
    const isUpdate = controlled;
    controlled = true;
    return isUpdate;
  };
}
