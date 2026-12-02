import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { AppError } from '../../shared/errors.js';

const provinceSchema = z.object({
  ProvinceID: z.number().int(),
  ProvinceName: z.string(),
}).passthrough();

const districtSchema = z.object({
  DistrictID: z.number().int(),
  DistrictName: z.string(),
}).passthrough();

const wardSchema = z.object({
  WardCode: z.union([z.string(), z.number()]).transform(String),
  WardName: z.string(),
}).passthrough();

const availableServiceSchema = z.object({
  service_id: z.number().int().positive(),
  service_type_id: z.number().int().optional(),
  short_name: z.string().optional(),
}).passthrough();

const shippingFeeSchema = z.object({
  total: z.number().nonnegative(),
}).passthrough();

const shippingOrderSchema = z.object({
  order_code: z.string().min(1),
  expected_delivery_time: z.string().nullable().optional(),
}).passthrough();

const shippingOrderDetailSchema = z.object({
  status: z.string().trim().min(1),
}).passthrough();

const leadTimeSchema = z.object({
  leadtime: z.number().int().positive(),
}).passthrough();

const responseSchema = z.object({
  code: z.number(),
  data: z.unknown(),
  message: z.string().optional(),
  code_message: z.string().optional(),
  code_message_value: z.string().optional(),
}).passthrough();

export type GhnConfig = Pick<Env, 'GHN_API_URL' | 'GHN_TOKEN' | 'GHN_SHOP_ID'> &
  Partial<Pick<Env, 'GHN_FROM_DISTRICT_ID' | 'GHN_FROM_WARD_CODE'>>;

export type GhnShippingFeeParams = {
  service_id: number;
  to_district_id: number;
  to_ward_code: string;
  weight: number;
  insurance_value?: number;
  coupon?: string;
};

export type GhnShippingOrderParams = GhnShippingFeeParams & {
  from_name: string;
  from_phone: string;
  from_address: string;
  from_district_id: number;
  from_ward_code: string;
  length: number;
  width: number;
  height: number;
  to_name: string;
  to_phone: string;
  to_address: string;
  cod_amount: number;
  insurance_value: number;
  content: string;
  required_note: 'KHONGCHOXEMHANG';
  payment_type_id: 2;
  items: Array<{
    name: string;
    code: string;
    quantity: number;
    price: number;
    weight: number;
    length: number;
    width: number;
    height: number;
  }>;
};

export type GhnShippingOrder = z.output<typeof shippingOrderSchema>;

// GHN lists 2002 as a second Hanoi entry using the same province code as 201.
const duplicateHanoiProvinceId = 2002;

export class GhnClient {
  constructor(
    private readonly config: GhnConfig,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  isConfigured(): boolean {
    return Boolean(
      this.config.GHN_TOKEN &&
      this.config.GHN_SHOP_ID &&
      this.config.GHN_FROM_DISTRICT_ID &&
      this.config.GHN_FROM_WARD_CODE,
    );
  }

  hasApiCredentials(): boolean {
    return Boolean(this.config.GHN_TOKEN && this.config.GHN_SHOP_ID);
  }

  getOrigin() {
    const districtId = this.config.GHN_FROM_DISTRICT_ID;
    const wardCode = this.config.GHN_FROM_WARD_CODE;
    return districtId && wardCode ? { districtId, wardCode } : null;
  }

  async getProvinces() {
    const data = await this.request('/master-data/province', 'GET', undefined, z.array(provinceSchema));
    return data
      .filter(({ ProvinceID, ProvinceName }) => ProvinceID !== duplicateHanoiProvinceId && !/^test\b/i.test(ProvinceName.trim()))
      .map(({ ProvinceID, ProvinceName }) => ({ provinceId: ProvinceID, provinceName: ProvinceName }));
  }

  async getDistricts(provinceId: number) {
    const data = await this.request('/master-data/district', 'POST', { province_id: provinceId }, z.array(districtSchema));
    return data.map(({ DistrictID, DistrictName }) => ({
      districtId: DistrictID,
      districtName: DistrictName,
    }));
  }

  async getWards(districtId: number) {
    const data = await this.request('/master-data/ward', 'POST', { district_id: districtId }, z.array(wardSchema));
    return data.map(({ WardCode, WardName }) => ({
      wardCode: WardCode,
      wardName: WardName,
    }));
  }

  async getAvailableServices(fromDistrictId: number, toDistrictId: number) {
    const data = await this.request(
      '/v2/shipping-order/available-services',
      'POST',
      {
        shop_id: Number(this.config.GHN_SHOP_ID),
        from_district: Number(fromDistrictId),
        to_district: Number(toDistrictId),
      },
      z.array(availableServiceSchema),
    );
    return data
      .map(({ service_id, service_type_id, short_name }) => ({
        serviceId: service_id,
        serviceTypeId: service_type_id,
        shortName: short_name,
      }))
      .sort((left, right) => Number(right.serviceTypeId === 2) - Number(left.serviceTypeId === 2));
  }

  async calculateShippingFee(params: GhnShippingFeeParams): Promise<number> {
    const fromDistrictId = this.config.GHN_FROM_DISTRICT_ID;
    const fromWardCode = this.config.GHN_FROM_WARD_CODE;
    if (!fromDistrictId || !fromWardCode) {
      throw new AppError(503, 'GHN_ORIGIN_NOT_CONFIGURED', 'Địa chỉ gửi hàng GHN chưa được cấu hình đầy đủ.');
    }

    const result = await this.request('/v2/shipping-order/fee', 'POST', {
      from_district_id: Number(fromDistrictId),
      from_ward_code: String(fromWardCode),
      to_district_id: Number(params.to_district_id),
      to_ward_code: String(params.to_ward_code),
      service_id: params.service_id,
      weight: Math.max(params.weight, 200),
      length: 20,
      width: 15,
      height: 10,
      ...(params.insurance_value === undefined ? {} : { insurance_value: params.insurance_value }),
      ...(params.coupon === undefined ? {} : { coupon: params.coupon }),
    }, shippingFeeSchema);
    return result.total;
  }

  async getLeadTime(params: Pick<GhnShippingFeeParams, 'service_id' | 'to_district_id' | 'to_ward_code'>): Promise<string> {
    const fromDistrictId = this.config.GHN_FROM_DISTRICT_ID;
    const fromWardCode = this.config.GHN_FROM_WARD_CODE;
    if (!fromDistrictId || !fromWardCode) {
      throw new AppError(503, 'GHN_ORIGIN_NOT_CONFIGURED', 'Địa chỉ gửi hàng GHN chưa được cấu hình đầy đủ.');
    }

    const result = await this.request('/v2/shipping-order/leadtime', 'POST', {
      from_district_id: Number(fromDistrictId),
      from_ward_code: String(fromWardCode),
      to_district_id: Number(params.to_district_id),
      to_ward_code: String(params.to_ward_code),
      service_id: params.service_id,
    }, leadTimeSchema);
    return new Date(result.leadtime * 1000).toISOString();
  }

  async createShippingOrder(params: GhnShippingOrderParams): Promise<GhnShippingOrder> {
    return this.request('/v2/shipping-order/create', 'POST', {
      ...params,
      from_name: params.from_name || 'NEXUS Store',
      from_phone: String(params.from_phone),
      from_address: params.from_address,
      from_district_id: Number(params.from_district_id),
      from_ward_code: String(params.from_ward_code),
      to_name: String(params.to_name),
      to_phone: String(params.to_phone),
      to_address: String(params.to_address),
      to_district_id: Number(params.to_district_id),
      to_ward_code: String(params.to_ward_code),
      cod_amount: Math.min(Math.round(params.cod_amount), 50_000_000),
      insurance_value: Math.min(Math.round(params.insurance_value), 5_000_000),
      weight: Math.max(params.weight, 200),
      length: 20,
      width: 15,
      height: 10,
      payment_type_id: 2,
      required_note: 'KHONGCHOXEMHANG',
    }, shippingOrderSchema);
  }

  async switchShippingOrderStatus(action: 'cancel' | 'storing' | 'return', orderCode: string): Promise<void> {
    await this.request(`/v2/switch-status/${action}`, 'POST', { order_codes: [orderCode] }, z.unknown());
  }

  async getShippingOrderDetail(orderCode: string): Promise<{ status: string }> {
    return this.request('/v2/shipping-order/detail', 'POST', { order_code: orderCode }, shippingOrderDetailSchema);
  }

  private async request<T extends z.ZodType>(
    path: string,
    method: 'GET' | 'POST',
    body: Record<string, unknown> | undefined,
    dataSchema: T,
  ): Promise<z.output<T>> {
    const { GHN_API_URL, GHN_TOKEN, GHN_SHOP_ID } = this.config;
    if (!GHN_TOKEN || !GHN_SHOP_ID) {
      throw new AppError(503, 'GHN_NOT_CONFIGURED', 'Dịch vụ GHN chưa được cấu hình.');
    }

    let response: Response;
    const url = `${GHN_API_URL.replace(/\/+$/, '')}${path}`;
    try {
      response = await this.fetcher(url, {
        method,
        headers: {
          Accept: 'application/json',
          Token: GHN_TOKEN,
          ShopId: GHN_SHOP_ID,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new AppError(502, 'GHN_UNAVAILABLE', 'Không thể kết nối dịch vụ GHN.');
    }

    if (!response.ok) {
      const responseBody = await response.text();
      console.error('[GHN] request failed', {
        url,
        status: response.status,
        statusText: response.statusText,
        body: responseBody,
      });
      let upstreamMessage: string | undefined;
      try {
        const upstream = JSON.parse(responseBody) as Record<string, unknown>;
        if (typeof upstream.code_message_value === 'string') upstreamMessage = upstream.code_message_value;
        else if (typeof upstream.code_message === 'string') upstreamMessage = upstream.code_message;
        else if (typeof upstream.message === 'string') upstreamMessage = upstream.message;
      } catch {}
      throw new AppError(
        502,
        'GHN_REQUEST_FAILED',
        upstreamMessage
          ? `GHN từ chối yêu cầu: ${upstreamMessage}`
          : `GHN trả về HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}.`,
      );
    }

    const responseBody = await response.text();
    let payload: unknown;
    try {
      payload = JSON.parse(responseBody);
    } catch {
      console.error('[GHN] invalid JSON response', {
        url,
        status: response.status,
        statusText: response.statusText,
        body: responseBody,
      });
      throw new AppError(502, 'GHN_RESPONSE_INVALID', 'Phản hồi từ GHN không hợp lệ.');
    }

    const envelope = responseSchema.safeParse(payload);
    if (!envelope.success || envelope.data.code !== 200) {
      console.error('[GHN] API returned an error payload', {
        url,
        status: response.status,
        statusText: response.statusText,
        body: responseBody,
      });
      const upstreamMessage = envelope.success
        ? envelope.data.code_message_value || envelope.data.code_message || envelope.data.message
        : undefined;
      throw new AppError(
        502,
        'GHN_REQUEST_FAILED',
        upstreamMessage ? `GHN từ chối yêu cầu: ${upstreamMessage}` : 'GHN từ chối yêu cầu.',
      );
    }
    const parsedData = dataSchema.safeParse(envelope.data.data);
    if (!parsedData.success) {
      console.error('[GHN] invalid response data', {
        url,
        status: response.status,
        statusText: response.statusText,
        body: responseBody,
      });
      throw new AppError(502, 'GHN_RESPONSE_INVALID', 'Phản hồi dữ liệu địa chỉ từ GHN không hợp lệ.');
    }
    return parsedData.data;
  }
}
