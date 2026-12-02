import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthService } from '../user/services/auth.service.js';
import { BuyerAuctionController } from './buyer-auction-controller.js';
import type { BuyerAuctionService } from './buyer-auction-service.js';
import type { BuyerAuctionRealtimePublisher } from './buyer-auction-websocket.js';

export function buyerAuctionRouter(
  auth: AuthService,
  service: BuyerAuctionService,
  realtime?: BuyerAuctionRealtimePublisher,
): Router {
  const router = Router();
  const controller = new BuyerAuctionController(auth, service, realtime);
  const readLimit = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  const bidLimit = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  router.get('/buyer/auctions', readLimit, controller.list);
  router.get('/buyer/my-auctions', readLimit, controller.myAuctions);
  router.get('/buyer/auctions/:auction_id/bids', readLimit, controller.history);
  router.post('/buyer/auctions/:auction_id/bids', bidLimit, controller.placeBid);
  router.get('/buyer/auctions/:auction_id', readLimit, controller.detail);
  return router;
}
