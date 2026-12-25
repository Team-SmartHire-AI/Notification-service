import type { AppContainer } from '../container.js';

export function createReadiness(
  { smtp, db }: { smtp?: { verify(): Promise<boolean> }; db?: AppContainer['db'] },
  subscribed: () => boolean,
) {
  let lastCheck = 0;
  let healthy = false;
  let pending: Promise<void> | undefined;

  return async () => {
    if (!smtp || !subscribed()) return false;
    if (!pending && (!lastCheck || Date.now() - lastCheck >= 30000)) {
      pending = Promise.all([smtp.verify(), db?.command({ ping: 1 }, { timeoutMS: 3000 })])
        .then(
          ([verified]) => {
            healthy = verified === true;
          },
          () => {
            healthy = false;
          },
        )
        .finally(() => {
          lastCheck = Date.now();
          pending = undefined;
        });
    }
    await pending;
    return healthy && subscribed();
  };
}
