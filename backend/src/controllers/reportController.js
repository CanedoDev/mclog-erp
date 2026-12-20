const reportService = require('../services/reportService');

class ReportController {
  async getDashboard(req, res, next) {
    try {
      const kpis = await reportService.getDashboardKpis(req.user.organizationId, {
        period: req.query.period
      });
      res.json(kpis);
    } catch (err) {
      next(err);
    }
  }

  async getServiceLines(req, res, next) {
    try {
      const perf = await reportService.getServiceLinePerformance(req.user.organizationId, {
        period: req.query.period
      });
      res.json(perf);
    } catch (err) {
      next(err);
    }
  }

  async getFleetMetrics(req, res, next) {
    try {
      const metrics = await reportService.getFleetMetrics(req.user.organizationId, {
        period: req.query.period
      });
      res.json(metrics);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new ReportController();
