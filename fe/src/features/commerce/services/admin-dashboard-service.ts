import { apiClient } from '../../../api/api-client';
import type { AdminDashboardData,DashboardRange } from '../types/admin-dashboard-types';
export const adminDashboardService={
  async get(timeRange:DashboardRange,signal?:AbortSignal):Promise<AdminDashboardData> {
    const result=(await apiClient.get<{data:AdminDashboardData}>('/admin/dashboard',{params:{timeRange},signal})).data.data;
    if(!result?.range||!result.metrics||!Array.isArray(result.chartSeries))throw new Error('Dữ liệu Tổng quan từ máy chủ chưa hợp lệ.');
    return result;
  },
};
