import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hash } from 'bcryptjs';
import type pg from 'pg';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
import { PgBuyerAuctionRepository } from '../src/modules/auction/buyer-auction-repository.js';
import { DrizzleBuyerAuctionRepository } from '../src/modules/auction/drizzle-buyer-auction-repository.js';
import { BuyerAuctionService } from '../src/modules/auction/buyer-auction-service.js';
import type { RequestMeta } from '../src/modules/user/types/auth.js';

describe.skipIf(process.env.NEXUS_BUYER_SQL_TEST !== '1')(
  'Buyer auction PostgreSQL rollback integration',
  { timeout: 30000 },
  () => {
    let pool: pg.Pool;
    let client: pg.PoolClient;
    let adapter: pg.Pool;
    let buyerId: string;
    let otherBuyerId: string;
    let auctionId: string;
    let service: BuyerAuctionService;
    const meta: RequestMeta = {
      ip: '127.0.0.1',
      userAgent: 'buyer-auction-postgres-test',
      traceId: 'buyer-auction-postgres-test',
    };

    beforeAll(async () => {
      const env = readEnv({ ...process.env, NODE_ENV: 'development' });
      pool = createPool(env);
      client = await pool.connect();
      const guard = await client.query<{ value: string }>(
        `SELECT config_value AS value FROM public.system_configs
         WHERE config_key = 'SYSTEM_ENV' AND is_secret = false`,
      );
      if (JSON.parse(guard.rows[0]?.value ?? 'null') !== 'DEV') {
        throw new Error('DEV database required for rollback integration test');
      }
      await client.query('BEGIN');
      adapter = {
        query: (text: string, values?: unknown[]) => client.query(text, values),
        connect: async () => ({
          query: async (text: string, values?: unknown[]) => {
            if (text === 'BEGIN') return client.query('SAVEPOINT buyer_auction_test');
            if (text === 'COMMIT') return client.query('RELEASE SAVEPOINT buyer_auction_test');
            if (text === 'ROLLBACK') {
              await client.query('ROLLBACK TO SAVEPOINT buyer_auction_test');
              return client.query('RELEASE SAVEPOINT buyer_auction_test');
            }
            return client.query(text, values);
          },
          release: () => {},
        }),
      } as unknown as pg.Pool;

      const username = `buyer_auc_${Date.now()}`;
      const passwordHash = await hash('buyer-auction-sql-test', 4);
      const user = await client.query<{ id: string }>(
        `INSERT INTO public.users
           (username, email, phone, identity_number, full_name, password_hash, gender, status, reputation_score)
         VALUES ($1, $2, $3, $4, 'Buyer Auction SQL Test', $5, 'UNSPECIFIED', 'ACTIVE', 100)
         RETURNING user_id::text AS id`,
        [username, `${username}@example.invalid`, username, username, passwordHash],
      );
      buyerId = user.rows[0]!.id;
      await client.query(
        `INSERT INTO public.user_roles (user_id, role_id)
         SELECT $1::bigint, role_id FROM public.roles
         WHERE role_code = 'BUYER' AND deleted_at IS NULL`,
        [buyerId],
      );

      const otherBuyerUsername = `buyer${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const otherBuyer = await client.query<{ id: string }>(
        `INSERT INTO public.users
           (username, email, phone, identity_number, full_name, password_hash, gender, status, reputation_score)
         VALUES ($1, $2, $3, $4, 'Buyer Auction Outbid SQL Test', $5, 'UNSPECIFIED', 'ACTIVE', 100)
         RETURNING user_id::text AS id`,
        [
          otherBuyerUsername,
          `${otherBuyerUsername}@example.invalid`,
          otherBuyerUsername,
          otherBuyerUsername,
          passwordHash,
        ],
      );
      otherBuyerId = otherBuyer.rows[0]!.id;
      await client.query(
        `INSERT INTO public.user_roles (user_id, role_id)
         SELECT $1::bigint, role_id FROM public.roles
         WHERE role_code = 'BUYER' AND deleted_at IS NULL`,
        [otherBuyerId],
      );

      const sellerUsername = `${username}_seller`;
      const seller = await client.query<{ id: string }>(
        `INSERT INTO public.users
           (username, email, phone, identity_number, full_name, password_hash, gender, status)
         VALUES ($1, $2, $3, $4, 'Buyer Auction SQL Seller', $5, 'UNSPECIFIED', 'ACTIVE')
         RETURNING user_id::text AS id`,
        [sellerUsername, `${sellerUsername}@example.invalid`, sellerUsername, sellerUsername, passwordHash],
      );
      const category = await client.query<{ id: string }>(
        `SELECT category_id::text AS id FROM public.categories
         WHERE status = 'ACTIVE' AND deleted_at IS NULL LIMIT 1`,
      );
      if (!category.rows[0]) throw new Error('Active category required for rollback integration test');
      const product = await client.query<{ id: string }>(
        `INSERT INTO public.products
           (seller_id, category_id, product_name, slug, description, base_price, status, listing_type)
         VALUES ($1::bigint, $2::bigint, 'Buyer auction SQL test product', $3,
           'Rollback-only integration fixture', 1000, 'ACTIVE', 'AUCTION')
         RETURNING product_id::text AS id`,
        [seller.rows[0]!.id, category.rows[0]!.id, `${username}-product`],
      );
      const sku = await client.query<{ id: string }>(
        `INSERT INTO public.product_skus (product_id, sku_code, price, weight_grams, status)
         VALUES ($1::bigint, $2, 1000, 100, 'ACTIVE')
         RETURNING sku_id::text AS id`,
        [product.rows[0]!.id, `${username}-sku`],
      );
      const auction = await client.query<{ id: string }>(
        `INSERT INTO public.auctions
           (auction_code, product_id, sku_id, seller_id, starting_price, current_price,
            bid_increment, start_at, end_at, original_end_at, visibility, status)
         VALUES ($1, $2::bigint, $3::bigint, $4::bigint, 1000, 1000, 100,
           CURRENT_TIMESTAMP - interval '1 hour', CURRENT_TIMESTAMP + interval '1 day',
           CURRENT_TIMESTAMP + interval '1 day', 'PUBLIC', 'ACTIVE')
         RETURNING uuid::text AS id`,
        [`AUC-BUYER-TEST-${Date.now()}`, product.rows[0]!.id, sku.rows[0]!.id, seller.rows[0]!.id],
      );
      auctionId = auction.rows[0]!.id;
      service = new BuyerAuctionService(new PgBuyerAuctionRepository(adapter));
    }, 30000);

    afterAll(async () => {
      if (client) {
        await client.query('ROLLBACK').catch(() => undefined);
        client.release();
      }
      await pool?.end();
    });

    it('reads real auction data, validates bids, replays idempotently, and settles the winner', async () => {
      const initial = await service.list(buyerId, { page: 1, pageSize: 10 });
      expect(initial.items.some(item => item.auction_id === auctionId)).toBe(true);

      const detail = await service.detail(buyerId, auctionId);
      expect(detail.current_price).toBe('1000');
      const input = { amount: '1000', idempotencyKey: `buyer-sql-${Date.now()}` };
      await expect(service.placeBid(buyerId, auctionId, {
        amount: '900',
        idempotencyKey: `buyer-sql-invalid-${Date.now()}`,
      }, meta)).rejects.toMatchObject({ code: 'BID_BELOW_MINIMUM' });
      const first = await service.placeBid(buyerId, auctionId, input, meta);
      const replay = await service.placeBid(buyerId, auctionId, input, meta);
      expect(first.idempotent_replay).toBe(false);
      expect(replay).toMatchObject({ bid_id: first.bid_id, idempotent_replay: true });
      await expect(service.placeBid(buyerId, auctionId, {
        amount: '1100',
        idempotencyKey: input.idempotencyKey,
      }, meta)).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
      expect((await service.bidHistory(buyerId, auctionId, 1, 20)).items).toHaveLength(1);
      expect((await service.myAuctions(buyerId, { page: 1, pageSize: 10 })).items[0])
        .toMatchObject({ participation: 'LEADING', your_bid_count: 1 });

      await client.query(
        `UPDATE public.auctions SET end_at = CURRENT_TIMESTAMP - interval '1 second'
         WHERE uuid::text = $1`,
        [auctionId],
      );
      expect(await service.settleExpired()).toBeGreaterThanOrEqual(1);
      expect(await service.detail(buyerId, auctionId)).toMatchObject({
        status: 'SETTLED',
        winner: 'YOU',
        final_price: '1000',
      });
      expect((await service.myAuctions(buyerId, { page: 1, pageSize: 10 })).items[0])
        .toMatchObject({ participation: 'WON', final_price: '1000' });
      const settlement = await client.query<{ status: string }>(
        `SELECT status FROM public.auction_settlements
         WHERE auction_id = (SELECT auction_id FROM public.auctions WHERE uuid::text = $1)`,
        [auctionId],
      );
      expect(settlement.rows[0]?.status).toBe('PENDING');
      const outboxEvent = await client.query<{ event_type: string }>(
        `SELECT event_type FROM public.integration_outbox
         WHERE aggregate_type = 'AUCTION' AND aggregate_id = $1
           AND event_type = 'AuctionWon'`,
        [auctionId],
      );
      expect(outboxEvent.rows).toHaveLength(1);

      const noBidAuction = await client.query<{ id: string }>(
        `INSERT INTO public.auctions
           (auction_code, product_id, sku_id, seller_id, starting_price, current_price,
            bid_increment, start_at, end_at, original_end_at, visibility, status)
         SELECT $2, product_id, sku_id, seller_id, starting_price, starting_price,
            bid_increment, CURRENT_TIMESTAMP - interval '1 hour',
            CURRENT_TIMESTAMP - interval '1 second',
            CURRENT_TIMESTAMP - interval '1 second', visibility, 'ACTIVE'
         FROM public.auctions WHERE uuid::text = $1
         RETURNING uuid::text AS id`,
        [auctionId, `AUC-BUYER-NOBID-${Date.now()}`],
      );
      const noBidAuctionId = noBidAuction.rows[0]!.id;
      expect(await service.settleExpired()).toBeGreaterThanOrEqual(1);
      expect(await service.detail(buyerId, noBidAuctionId)).toMatchObject({
        status: 'ENDED',
        winner: null,
        final_price: null,
      });

      await client.query(
        `UPDATE public.auction_settlements
         SET payment_deadline_at = CURRENT_TIMESTAMP - interval '1 second'
         WHERE auction_id = (SELECT auction_id FROM public.auctions WHERE uuid::text = $1)`,
        [auctionId],
      );
      expect(await service.settleExpired()).toBeGreaterThanOrEqual(1);
      const timedOutSettlement = await client.query<{ status: string }>(
        `SELECT status FROM public.auction_settlements
         WHERE auction_id = (SELECT auction_id FROM public.auctions WHERE uuid::text = $1)`,
        [auctionId],
      );
      expect(timedOutSettlement.rows[0]?.status).toBe('PAYMENT_TIMEOUT');
      const timeoutEvent = await client.query<{ penalty_score: string }>(
        `SELECT payload::jsonb ->> 'penaltyScore' AS penalty_score
         FROM public.integration_outbox
         WHERE aggregate_type = 'AUCTION' AND aggregate_id = $1
           AND event_type = 'AuctionPaymentTimeout'`,
        [auctionId],
      );
      expect(Number(timeoutEvent.rows[0]?.penalty_score)).toBeGreaterThan(0);
    });

    it('accepts valid bids and applies the anti-sniping limit equally in both PostgreSQL adapters', async () => {
      const antiSniping = await client.query<{ config_value: string }>(
        `SELECT config_value FROM public.system_configs
         WHERE config_key = 'ANTI_SNIPING_ENABLED' AND is_secret = false`,
      );
      if (antiSniping.rows[0]) {
        await client.query(
          `UPDATE public.system_configs SET config_value = 'true'
           WHERE config_key = 'ANTI_SNIPING_ENABLED' AND is_secret = false`,
        );
      }

      for (const [name, repository] of [
        ['pg', new PgBuyerAuctionRepository(adapter)],
        ['drizzle', new DrizzleBuyerAuctionRepository(adapter)],
      ] as const) {
        const created = await client.query<{ id: string }>(
          `INSERT INTO public.auctions
             (auction_code, product_id, sku_id, seller_id, starting_price, current_price,
              bid_increment, start_at, end_at, original_end_at, visibility, status,
              extension_count, max_extension_count)
           SELECT $1, product_id, sku_id, seller_id, 1000, 1000, 100,
              CURRENT_TIMESTAMP AT TIME ZONE 'UTC' - interval '1 hour',
              CURRENT_TIMESTAMP AT TIME ZONE 'UTC' + interval '2 minutes',
              CURRENT_TIMESTAMP AT TIME ZONE 'UTC' + interval '2 minutes',
              'PUBLIC', 'ACTIVE', 9, 10
           FROM public.auctions WHERE uuid::text = $2
           RETURNING uuid::text AS id`,
          [`AUC-${randomUUID()}`, auctionId],
        );
        const testAuctionId = created.rows[0]?.id;
        if (!testAuctionId) throw new Error('Auction fixture source is unavailable');
        const bidService = new BuyerAuctionService(repository);

        await expect(bidService.placeBid(
          buyerId,
          testAuctionId,
          { amount: '900', idempotencyKey: `auction-${name}-${randomUUID()}` },
          meta,
        )).rejects.toMatchObject({ code: 'BID_BELOW_MINIMUM' });
        const lastExtension = await bidService.placeBid(
          buyerId,
          testAuctionId,
          { amount: '1000', idempotencyKey: `auction-${name}-${randomUUID()}` },
          meta,
        );
        expect(lastExtension.extension_limit_user_ids).toContain(buyerId);
        const afterLimit = await client.query<{ extension_count: number; remaining_seconds: string }>(
          `SELECT extension_count,
              EXTRACT(EPOCH FROM (end_at - (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')))::text AS remaining_seconds
           FROM public.auctions WHERE uuid::text = $1`,
          [testAuctionId],
        );
        expect(afterLimit.rows[0]?.extension_count).toBe(10);
        expect(Number(afterLimit.rows[0]?.remaining_seconds)).toBeGreaterThan(240);

        await client.query(
          `UPDATE public.auctions
           SET end_at = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + interval '2 minutes'
           WHERE uuid::text = $1`,
          [testAuctionId],
        );
        const beforeCappedBid = await client.query<{ remaining_seconds: string }>(
          `SELECT EXTRACT(EPOCH FROM (end_at - (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')))::text AS remaining_seconds
           FROM public.auctions WHERE uuid::text = $1`,
          [testAuctionId],
        );
        const cappedBid = await bidService.placeBid(
          buyerId,
          testAuctionId,
          { amount: '1100', idempotencyKey: `auction-${name}-${randomUUID()}` },
          meta,
        );
        expect(cappedBid.extension_limit_user_ids).toBeUndefined();
        expect(cappedBid.outbid_user_id).toBeUndefined();
        const afterCappedBid = await client.query<{ extension_count: number; remaining_seconds: string; current_price: string }>(
          `SELECT extension_count, current_price::text,
              EXTRACT(EPOCH FROM (end_at - (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')))::text AS remaining_seconds
           FROM public.auctions WHERE uuid::text = $1`,
          [testAuctionId],
        );
        expect(afterCappedBid.rows[0]?.extension_count).toBe(10);
        expect(afterCappedBid.rows[0]?.current_price).toBe('1100.00');
        expect(Math.abs(
          Number(beforeCappedBid.rows[0]?.remaining_seconds) -
          Number(afterCappedBid.rows[0]?.remaining_seconds),
        )).toBeLessThan(5);

        const outbid = await bidService.placeBid(
          otherBuyerId,
          testAuctionId,
          { amount: '1200', idempotencyKey: `auction-${name}-${randomUUID()}` },
          meta,
        );
        expect(outbid.outbid_user_id).toBe(buyerId);
        const outbidNotifications = await client.query<{
          user_id: string;
          title: string;
          content: string;
        }>(
          `SELECT user_id::text, title, content
           FROM public.notifications
           WHERE notification_type = 'AUCTION_OUTBID'
             AND related_entity_type = 'AUCTION'
             AND related_entity_id = (
               SELECT auction_id FROM public.auctions WHERE uuid::text = $1
             )
           ORDER BY notification_id`,
          [testAuctionId],
        );
        expect(outbidNotifications.rows).toEqual([{
          user_id: buyerId,
          title: 'Bạn đã bị vượt giá',
          content: 'trong phiên đấu giá Buyer auction SQL test product',
        }]);
        const latestSnapshot = await bidService.detail(buyerId, testAuctionId);
        expect(latestSnapshot.current_price).toBe('1200');
        expect(latestSnapshot.bid_count).toBe(3);
        const internalAuction = await client.query<{ id: string }>(
          `SELECT auction_id::text AS id FROM public.auctions WHERE uuid::text = $1`,
          [testAuctionId],
        );
        const detailFromNotificationRoute = await bidService.detail(
          buyerId,
          internalAuction.rows[0]!.id,
        );
        expect(detailFromNotificationRoute.auction_id).toBe(testAuctionId);
      }
    });

    it('serializes competing Buyer bids against the committed PostgreSQL auction row', async () => {
      const username = `bar${Date.now().toString().slice(-10)}`;
      const passwordHash = await hash('buyer-auction-concurrency-test', 4);
      const fixture = {
        userIds: [] as string[],
        productId: '',
        skuId: '',
        auctionId: '',
        auctionInternalId: '',
      };
      const setup = await pool.connect();
      try {
        await setup.query('BEGIN');
        for (const suffix of ['one', 'two', 'seller']) {
          const user = await setup.query<{ id: string }>(
            `INSERT INTO public.users
               (username, email, phone, identity_number, full_name, password_hash,
                gender, status, reputation_score)
             VALUES ($1, $2, $3, $4, $5, $6, 'UNSPECIFIED', 'ACTIVE', 100)
             RETURNING user_id::text AS id`,
            [
              `${username}_${suffix}`,
              `${username}_${suffix}@example.invalid`,
              `${username}_${suffix}`,
              `${username}_${suffix}`,
              `Auction race ${suffix}`,
              passwordHash,
            ],
          );
          fixture.userIds.push(user.rows[0]!.id);
          await setup.query(
            `INSERT INTO public.user_roles (user_id, role_id)
             SELECT $1::bigint, role_id FROM public.roles
             WHERE role_code = $2 AND deleted_at IS NULL`,
            [user.rows[0]!.id, suffix === 'seller' ? 'SELLER' : 'BUYER'],
          );
        }
        const category = await setup.query<{ id: string }>(
          `SELECT category_id::text AS id FROM public.categories
           WHERE status = 'ACTIVE' AND deleted_at IS NULL LIMIT 1`,
        );
        if (!category.rows[0]) throw new Error('Active category required for concurrency test');
        const product = await setup.query<{ id: string }>(
          `INSERT INTO public.products
             (seller_id, category_id, product_name, slug, description, base_price, status, listing_type)
           VALUES ($1::bigint, $2::bigint, 'Buyer auction race test product', $3,
             'Temporary committed concurrency fixture', 1000, 'ACTIVE', 'AUCTION')
           RETURNING product_id::text AS id`,
          [fixture.userIds[2], category.rows[0].id, `${username}-product`],
        );
        fixture.productId = product.rows[0]!.id;
        const sku = await setup.query<{ id: string }>(
          `INSERT INTO public.product_skus (product_id, sku_code, price, weight_grams, status)
           VALUES ($1::bigint, $2, 1000, 100, 'ACTIVE')
           RETURNING sku_id::text AS id`,
          [fixture.productId, `${username}-sku`],
        );
        fixture.skuId = sku.rows[0]!.id;
        const auction = await setup.query<{ id: string; internal_id: string }>(
          `INSERT INTO public.auctions
             (auction_code, product_id, sku_id, seller_id, starting_price, current_price,
              bid_increment, start_at, end_at, original_end_at, visibility, status)
           VALUES ($1, $2::bigint, $3::bigint, $4::bigint, 1000, 1000, 100,
             CURRENT_TIMESTAMP - interval '1 hour', CURRENT_TIMESTAMP + interval '1 day',
             CURRENT_TIMESTAMP + interval '1 day', 'PUBLIC', 'ACTIVE')
           RETURNING uuid::text AS id, auction_id::text AS internal_id`,
          [
            `AUC-BUYER-RACE-${Date.now()}`,
            fixture.productId,
            fixture.skuId,
            fixture.userIds[2],
          ],
        );
        fixture.auctionId = auction.rows[0]!.id;
        fixture.auctionInternalId = auction.rows[0]!.internal_id;
        await setup.query('COMMIT');
      } catch (error) {
        await setup.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        setup.release();
      }

      try {
        const raceService = new BuyerAuctionService(new PgBuyerAuctionRepository(pool));
        const results = await Promise.allSettled(
          fixture.userIds.slice(0, 2).map((id, index) =>
            raceService.placeBid(
              id,
              fixture.auctionId,
              { amount: '1100', idempotencyKey: `buyer-race-${username}-${index}` },
              meta,
            ),
          ),
        );
        const successes = results.filter(result => result.status === 'fulfilled');
        const failures = results.filter(result => result.status === 'rejected');
        expect(successes).toHaveLength(1);
        expect(failures).toHaveLength(1);
        expect(failures[0]).toMatchObject({ reason: { code: 'BID_BELOW_MINIMUM' } });
        const persisted = await pool.query<{ current_price: string; bid_count: number }>(
          `SELECT a.current_price::text AS current_price,
             (SELECT COUNT(*)::int FROM public.auction_bids b
              WHERE b.auction_id = a.auction_id AND b.status = 'VALID') AS bid_count
           FROM public.auctions a WHERE a.uuid::text = $1`,
          [fixture.auctionId],
        );
        expect(Number(persisted.rows[0]?.current_price)).toBe(1100);
        expect(persisted.rows[0]?.bid_count).toBe(1);
      } finally {
        const cleanup = await pool.connect();
        try {
          await cleanup.query('BEGIN');
          await cleanup.query(
            `DELETE FROM public.event_logs
             WHERE aggregate_id = $1 OR operator_user_id = ANY($2::bigint[])`,
            [fixture.auctionId, fixture.userIds],
          );
          await cleanup.query(
            `DELETE FROM public.integration_outbox
             WHERE aggregate_type = 'AUCTION' AND aggregate_id = $1`,
            [fixture.auctionId],
          );
          await cleanup.query(
            `DELETE FROM public.audit_logs
             WHERE actor_user_id = ANY($1::bigint[]) AND action = 'AUCTION.BID'`,
            [fixture.userIds],
          );
          await cleanup.query(
            `DELETE FROM public.notification_delivery_attempts
             WHERE notification_id IN (
               SELECT notification_id FROM public.notifications WHERE user_id = ANY($1::bigint[])
             )`,
            [fixture.userIds],
          );
          await cleanup.query(
            `DELETE FROM public.notifications WHERE user_id = ANY($1::bigint[])`,
            [fixture.userIds],
          );
          if (fixture.auctionInternalId) {
            await cleanup.query(
              `DELETE FROM public.auction_settlements WHERE auction_id = $1::bigint`,
              [fixture.auctionInternalId],
            );
            await cleanup.query(
              `DELETE FROM public.auction_status_history WHERE auction_id = $1::bigint`,
              [fixture.auctionInternalId],
            );
            await cleanup.query(
              `DELETE FROM public.auction_access WHERE auction_id = $1::bigint`,
              [fixture.auctionInternalId],
            );
            await cleanup.query(
              `UPDATE public.auctions SET winning_bid_id = NULL WHERE auction_id = $1::bigint`,
              [fixture.auctionInternalId],
            );
            await cleanup.query(
              `DELETE FROM public.auction_bids WHERE auction_id = $1::bigint`,
              [fixture.auctionInternalId],
            );
            await cleanup.query(
              `DELETE FROM public.auctions WHERE auction_id = $1::bigint`,
              [fixture.auctionInternalId],
            );
          }
          if (fixture.skuId) {
            await cleanup.query(`DELETE FROM public.product_skus WHERE sku_id = $1::bigint`, [fixture.skuId]);
          }
          if (fixture.productId) {
            await cleanup.query(`DELETE FROM public.products WHERE product_id = $1::bigint`, [fixture.productId]);
          }
          if (fixture.userIds.length) {
            await cleanup.query(
              `DELETE FROM public.reputation_summaries WHERE user_id = ANY($1::bigint[])`,
              [fixture.userIds],
            );
            await cleanup.query(`DELETE FROM public.user_roles WHERE user_id = ANY($1::bigint[])`, [fixture.userIds]);
            await cleanup.query(`DELETE FROM public.users WHERE user_id = ANY($1::bigint[])`, [fixture.userIds]);
          }
          await cleanup.query('COMMIT');
        } catch (error) {
          await cleanup.query('ROLLBACK').catch(() => undefined);
          throw error;
        } finally {
          cleanup.release();
        }
        const remaining = await pool.query<{ users: number; auctions: number }>(
          `SELECT
             (SELECT COUNT(*)::int FROM public.users WHERE user_id = ANY($1::bigint[])) AS users,
             (SELECT COUNT(*)::int FROM public.auctions WHERE uuid::text = $2) AS auctions`,
          [fixture.userIds, fixture.auctionId],
        );
        expect(remaining.rows[0]).toEqual({ users: 0, auctions: 0 });
      }
    }, 30000);
  },
);
