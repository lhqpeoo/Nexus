import { Router, type ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import { AdminController } from './admin-controller.js';
import type { AdminService } from './admin-service.js';
import type { ShippingService } from '../shipping/shipping-service.js';
import type { BuyerAuctionService } from '../auction/buyer-auction-service.js';

export function adminRouter(auth: AuthService, service: AdminService, shipping?: ShippingService, buyerAuctions?: BuyerAuctionService): Router {
  const router = Router();
  const controller = new AdminController(auth, service, shipping, buyerAuctions);

  router.get('/dashboard', controller.getDashboard);
  router.get('/users', controller.listUsers);
  router.get('/users/:userId', controller.getUserDetail);
  router.get('/users/:userId/activity', controller.getUserActivity);
  router.get('/reputation/history', controller.listReputationHistory);
  router.post('/users', controller.createUser);
  router.put('/users/:userId', controller.updateUser);
  router.delete('/users/:userId', controller.deleteUser);
  router.post('/users/:userId/password', controller.changeUserPassword);
  router.post('/users/:userId/reputation', controller.adjustUserReputation);
  router.put('/users/:userId/roles', controller.assignUserRoles);

  router.get('/roles', controller.listRoles);
  router.get('/permissions', controller.listPermissions);
  router.post('/roles', controller.createRole);
  router.put('/roles/:roleCode', controller.updateRole);
  router.delete('/roles/:roleCode', controller.deleteRole);
  router.get('/orders', controller.listOrders);
  router.get('/orders/:orderId', controller.getOrderDetail);
  router.get('/orders/:orderId/receipt', controller.orderReceipt);
  router.post('/orders/:orderId/cancel', controller.cancelOrder);
  router.get('/auctions', controller.listAuctions);
  router.get('/auctions/:auctionId', controller.getAuctionDetail);
  router.get('/auctions/:auctionId/bids', controller.listAuctionBidHistory);
  router.post('/auctions/:auctionId/cancel', controller.cancelAuction);
  router.post('/auctions/:auctionId/end-early', controller.endAuctionEarly);

  router.get('/audit-logs', controller.listAuditLogs);
  router.get('/event-logs', controller.listEventLogs);
  router.get('/event-logs/:eventLogId', controller.getEventLogDetail);

  // Shipping & Logistics (SRS 3.6.2 & Role Admin RBAC)
  router.get('/shipping/stats', controller.getShippingStats);
  router.get('/shipping/shipments', controller.listShipments);
  router.get('/shipping/shipments/:shipmentUuid', controller.getShipmentDetail);
  router.get('/shipping/eligible-orders', controller.listEligibleOrders);
  router.post('/shipping/quote', controller.quoteShipment);
  router.post('/shipping/shipments', controller.createShipment);
  router.patch('/shipping/shipments/:shipmentUuid/status', controller.updateShipmentStatus);
  router.post('/shipping/shipments/:shipmentUuid/sync-ghn', controller.syncGhnShipment);
  router.post('/shipping/shipments/:shipmentUuid/override', controller.manualOverrideShipment);
  router.post('/shipping/shipments/:shipmentUuid/manual-override', controller.manualOverrideShipment);
  router.get('/shipping/export', controller.exportShipments);

  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (!(error instanceof AppError) && !(error instanceof ZodError)) {
      return next(error);
    }
    const status = error instanceof AppError ? error.status : 400;
    const firstIssue = error instanceof ZodError ? error.issues[0]?.message : undefined;
    res.status(status).json({
      statusCode: status,
      code: error instanceof AppError ? error.code : 'VALIDATION_ERROR',
      message:
        error instanceof AppError
          ? error.message
          : (firstIssue ?? 'Thông tin nhập vào chưa hợp lệ. Vui lòng kiểm tra lại.'),
      data: null,
      timestamp: new Date().toISOString(),
      traceId: res.locals.traceId,
      ...(error instanceof ZodError
        ? {
            errors: error.issues.map((issue) => ({
              field: issue.path.join('.'),
              message: issue.message,
            })),
          }
        : {}),
    });
  };

  router.use(errorHandler);
  return router;
}
