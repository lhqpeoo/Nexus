export type DashboardRange='today'|'7days'|'30days';
export interface AdminDashboardData {
  generatedAt:string;
  range:{key:DashboardRange;from:string;to:string;previousFrom:string;timezone:'UTC'};
  metrics:{gmv:{value:string;previous:string;change:number|null};orders:{value:number;previous:number;change:number|null};users:{value:number;previous:number;change:number|null};activeAuctions:number};
  chartSeries:{date:string;gmv:string;orders:number;bids:number}[];
  orderStatuses:{status:string;count:number}[];
  topAuctions:{auctionId:string;code:string;productName:string;startingPrice:string;currentPrice:string;bidCount:number;endAt:string}[];
  recentEvents:{eventId:string;type:string;title:string;module:string;actor:string;occurredAt:string|null}[];
  database:{latencyMs:number;checkedAt:string};
  systemHealth:{component:string;status:string;latencyMs:number|null;checkedAt:string|null}[];
  outbox:{pending:number;failed:number;oldestPendingAt:string|null};
}
