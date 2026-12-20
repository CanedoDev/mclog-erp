const test = require('node:test');
const assert = require('node:assert/strict');
const { periodStart } = require('../../src/utils/manualIndicatorPeriod');

test('Períodos manuais usam datas de calendário e semana iniciada na segunda', () => {
  for (const [date, periodicity, expected] of [
    ['2024-02-29', 'DAILY', '2024-02-29'],
    ['2023-01-01', 'WEEKLY', '2022-12-26'],
    ['2024-04-01', 'WEEKLY', '2024-04-01'],
    ['2024-02-29', 'MONTHLY', '2024-02-01'],
    ['2024-12-31', 'QUARTERLY', '2024-10-01'],
    ['2024-12-31', 'YEARLY', '2024-01-01']
  ]) {
    assert.equal(periodStart(new Date(date), periodicity).toISOString().slice(0, 10), expected);
  }
});
