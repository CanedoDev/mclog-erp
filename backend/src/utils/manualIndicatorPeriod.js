const PERIODICITIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];

function periodStart(date, periodicity) {
  const start = new Date(date);
  switch (periodicity) {
    case 'WEEKLY':
      start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
      break;
    case 'MONTHLY':
      start.setUTCDate(1);
      break;
    case 'QUARTERLY':
      start.setUTCMonth(Math.floor(start.getUTCMonth() / 3) * 3, 1);
      break;
    case 'YEARLY':
      start.setUTCMonth(0, 1);
      break;
  }
  return start;
}

module.exports = { PERIODICITIES, periodStart };
