import { z } from 'zod';

export const catalogSortValues = [
  'NEWEST',
  'PRICE_ASC',
  'PRICE_DESC',
  'NAME_ASC',
  'REPUTATION_DESC',
] as const;

export type CatalogSortBy = (typeof catalogSortValues)[number];

export const listProductsQueryDto = z
  .object({
    search: z.string().trim().max(200).optional(),
    categoryId: z.string().trim().regex(/^\d+$/).optional(),
    categorySlug: z.string().trim().max(120).optional(),
    conditionType: z.string().trim().max(40).optional(),
    inStockOnly: z
      .enum(['true', 'false'])
      .transform(v => v === 'true')
      .optional(),
    minPrice: z
      .string()
      .trim()
      .regex(/^\d+(\.\d+)?$/)
      .transform(v => Number(v))
      .optional(),
    maxPrice: z
      .string()
      .trim()
      .regex(/^\d+(\.\d+)?$/)
      .transform(v => Number(v))
      .optional(),
    minReputation: z
      .string()
      .trim()
      .regex(/^\d+$/)
      .transform(v => Number(v))
      .optional(),
    trustLevel: z.string().trim().max(40).optional(),
    sortBy: z.enum(catalogSortValues).default('NEWEST'),
    page: z
      .string()
      .trim()
      .regex(/^\d+$/)
      .transform(v => Math.max(1, Number(v)))
      .optional(),
    limit: z
      .string()
      .trim()
      .regex(/^\d+$/)
      .transform(v => Math.min(50, Math.max(1, Number(v))))
      .optional(),
    pageSize: z
      .string()
      .trim()
      .regex(/^\d+$/)
      .transform(v => Math.min(50, Math.max(1, Number(v))))
      .optional(),
  })
  .strict();

export type ListProductsQueryInput = z.infer<typeof listProductsQueryDto>;

export const productIdentifierParamDto = z
  .object({
    productId: z.string().trim().min(1).max(150),
  })
  .strict();

export const categoryIdentifierParamDto = z
  .object({
    categoryId: z.string().trim().min(1).max(150),
  })
  .strict();
