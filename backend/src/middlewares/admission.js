function admission({ concurrency = 4, maxWaiting = 12, timeoutMs = 4000 } = {}) {
  let inFlight = 0;
  const queue = [];

  function busy(res) {
    res.set('Retry-After', '5').status(503).json({
      error: { code: 'API_BUSY', message: 'Servidor ocupado. Tente novamente em alguns segundos.' }
    });
  }

  return (req, res, next) => {
    function enter() {
      inFlight++;
      function release() {
        res.off('finish', release);
        res.off('close', release);
        inFlight--;
        const waiter = queue.shift();
        if (waiter) waiter.run();
      }
      res.once('finish', release);
      res.once('close', release);
      next();
    }

    if (inFlight < concurrency) return enter();
    if (queue.length >= maxWaiting) return busy(res);

    function remove() {
      clearTimeout(timer);
      const index = queue.indexOf(waiter);
      if (index >= 0) queue.splice(index, 1);
    }
    const waiter = { run() { clearTimeout(timer); res.off('close', remove); enter(); } };
    const timer = setTimeout(() => {
      remove();
      res.off('close', remove);
      busy(res);
    }, timeoutMs);
    queue.push(waiter);
    res.once('close', remove);
  };
}
module.exports = admission;
