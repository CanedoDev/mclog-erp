const consultingService = require('../services/consultingService');

class ServicesController {
  async list(req, res, next) {
    try {
      const { customerId, type, status } = req.query;
      const list = await consultingService.listServices(req.user.organizationId, { customerId, type, status });
      res.json(list);
    } catch (err) {
      next(err);
    }
  }

  async getById(req, res, next) {
    try {
      const service = await consultingService.getServiceById(req.user.organizationId, req.params.id);
      res.json(service);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new ServicesController();
