export class ProcessCancelledError extends Error {
  constructor(signal) {
    super(`Operación cancelada por ${signal}.`);
    this.name = "ProcessCancelledError";
    this.signal = signal;
    this.exitCode = signal === "SIGINT" ? 130 : 143;
  }
}

export function waitForChildClose(
  child,
  { signalSource = process, onCancel = () => {} } = {},
) {
  return new Promise((resolve, reject) => {
    let cancellationSignal;
    let childError;

    const cleanup = () => {
      signalSource.off("SIGINT", onSigint);
      signalSource.off("SIGTERM", onSigterm);
      child.off("error", onError);
    };
    const cancel = (signal) => {
      if (cancellationSignal) return;
      cancellationSignal = signal;
      onCancel(signal);
      try {
        child.kill("SIGTERM");
      } catch {
        // Wait for close even if the child has already stopped.
      }
    };
    const onSigint = () => cancel("SIGINT");
    const onSigterm = () => cancel("SIGTERM");
    const onError = (error) => {
      childError = error;
    };

    signalSource.on("SIGINT", onSigint);
    signalSource.on("SIGTERM", onSigterm);
    child.on("error", onError);
    child.once("close", (code, signal) => {
      cleanup();
      if (cancellationSignal) {
        reject(new ProcessCancelledError(cancellationSignal));
      } else if (childError) {
        reject(childError);
      } else {
        resolve({ code, signal });
      }
    });
  });
}
