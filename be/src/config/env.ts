import { z } from 'zod';

const boolean = z.enum(['true', 'false']).transform(v => v === 'true');
const optionalSetting = (schema: z.ZodType<string>) => z.preprocess(v => v === '' ? undefined : v, schema.optional());
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  FRONTEND_ORIGIN: z.url().default('http://localhost:8443'),
  GHN_API_URL: z.url().default('https://dev-online-gateway.ghn.vn/shiip/public-api'),
  GHN_TOKEN: optionalSetting(z.string().trim().min(1)),
  GHN_SHOP_ID: optionalSetting(z.string().trim().regex(/^\d+$/)),
  GHN_WEBHOOK_SECRET: optionalSetting(z.string().trim().min(32)),
  GHN_FROM_DISTRICT_ID: z.preprocess(
    value => value === '' ? undefined : value,
    z.coerce.number().int().positive().optional(),
  ),
  GHN_FROM_WARD_CODE: optionalSetting(z.string().trim().min(1)),
  DATABASE_URL: z.string().min(1).optional(),
  DB_SERVER: z.string().min(1).default('localhost'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(1433),
  DB_NAME: z.string().min(1).default('nexus_marketplace'),
  DB_USER: z.string().min(1).default('sa'),
  DB_PASSWORD: z.string().min(1).optional().default(''),
  DB_ENCRYPT: boolean.default(true),
  DB_TRUST_CERTIFICATE: boolean.default(false),
  JWT_SECRET: z.string().min(48),
  AUTH_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  SMTP_HOST: optionalSetting(z.string().trim().min(1)),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: boolean.default(false),
  SMTP_USER: optionalSetting(z.string().min(1)),
  SMTP_PASSWORD: optionalSetting(z.string().min(1)),
  SMTP_FROM: optionalSetting(z.email()),
  PAYMENT_CALLBACK_SECRET: optionalSetting(z.string().min(32)),
  VIETQR_BANK_ID: optionalSetting(z.string().trim().min(1)),
  VIETQR_BANK_NAME: optionalSetting(z.string().trim().min(2).max(100)),
  VIETQR_ACCOUNT_NO: optionalSetting(z.string().trim().regex(/^\d{6,30}$/)),
  VIETQR_ACCOUNT_NAME: optionalSetting(z.string().trim().min(2).max(100)),
  VIETQR_TEMPLATE: optionalSetting(z.string().trim().min(1)),
  SEPAY_API_TOKEN: optionalSetting(z.string().trim().min(1)),
  SEPAY_WEBHOOK_API_KEY: optionalSetting(z.string().trim().min(1)),
  CLOUDINARY_CLOUD_NAME: optionalSetting(z.string().trim().regex(/^[A-Za-z0-9_-]{1,100}$/)),
  CLOUDINARY_API_KEY: optionalSetting(z.string().trim().regex(/^\d+$/)),
  CLOUDINARY_API_SECRET: optionalSetting(z.string().trim().min(1)),
  USE_ORM_REPOSITORY: boolean.default(true),
  GEMINI_API_KEY: optionalSetting(z.string().trim().min(1)),
  GEMINI_MODEL: z.string().trim().regex(/^gemini-[A-Za-z0-9._-]+$/).default('gemini-3.1-flash-lite'),
}).superRefine((v, ctx) => {
  const mail = [v.SMTP_HOST, v.SMTP_USER, v.SMTP_PASSWORD, v.SMTP_FROM];
  if (mail.some(Boolean) && !mail.every(Boolean))
    ctx.addIssue({ code: 'custom', path: ['SMTP_HOST'], message: 'Configure all SMTP credentials or leave them all unset.' });
  const cloudinary = [v.CLOUDINARY_CLOUD_NAME, v.CLOUDINARY_API_KEY, v.CLOUDINARY_API_SECRET];
  if (cloudinary.some(Boolean) && !cloudinary.every(Boolean))
    ctx.addIssue({ code: 'custom', path: ['CLOUDINARY_CLOUD_NAME'], message: 'Configure all three Cloudinary credentials or leave them all unset.' });
  const vietQr = [
    ['VIETQR_BANK_ID', v.VIETQR_BANK_ID],
    ['VIETQR_BANK_NAME', v.VIETQR_BANK_NAME],
    ['VIETQR_ACCOUNT_NO', v.VIETQR_ACCOUNT_NO],
    ['VIETQR_ACCOUNT_NAME', v.VIETQR_ACCOUNT_NAME],
  ] as const;
  if (v.NODE_ENV === 'production' && vietQr.some(([, value]) => value)) {
    for (const [key, value] of vietQr) {
      if (!value) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'Configure all VietQR beneficiary fields or leave them all unset.',
        });
      }
    }
  }
  if (v.NODE_ENV === 'production' && vietQr.every(Boolean) && !v.PAYMENT_CALLBACK_SECRET)
    ctx.addIssue({ code: 'custom', path: ['PAYMENT_CALLBACK_SECRET'], message: 'Production VietQR requires a payment webhook secret.' });
  if (v.NODE_ENV === 'production' && (!v.FRONTEND_ORIGIN.startsWith('https://') || (!v.DATABASE_URL && (!v.DB_ENCRYPT || v.DB_TRUST_CERTIFICATE))))
    ctx.addIssue({ code: 'custom', message: 'Production requires TLS and a validated database certificate.' });
});
export type Env = z.infer<typeof envSchema>;
export function readEnv(input: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(input);
  if (!result.success) throw new Error(`Invalid environment: ${result.error.issues.map(i => i.path.join('.') || 'TLS settings').join(', ')}`);
  return result.data;
}
