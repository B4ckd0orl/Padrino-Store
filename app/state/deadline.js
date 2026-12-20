// One deadline for every wait, the store's rule since 2026-12-18: a host that answers nothing must
// not hold a download still. The error carries `timeout` so a wait that ran out is never counted
// as a host's answer (state/download-queue.js tells the two apart).

  function withDeadline(promise, ms, message = "The host did not answer in time. Retry or enter the final file link.") {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const failure = new Error(message);
        failure.timeout = true;
        reject(failure);
      }, ms);
      promise.then((value) => {
        clearTimeout(timer);
        resolve(value);
      }, (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
  }

export { withDeadline };
