import type { IconName } from "../../types/presentation";
import { catalogProductImages, auctionProductImages } from "../../mocks/pages/admin-home";
export { catalogProductImages, auctionProductImages } from "../../mocks/pages/admin-home";

export type SellerPage =
  | "Bảng điều khiển"
  | "Sản phẩm"
  | "Kho & SKU"
  | "Đơn hàng"
  | "Đấu giá"
  | "Fulfillment & Shipping"
  | "Uy tín"
  | "Thông báo";

export type SellerProductStatus = "DRAFT" | "ACTIVE" | "INACTIVE";

export type SellerProduct = {
  id: string;
  sellerId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  images: string[];
  variants: string[];
  status: SellerProductStatus;
  updated: string;
  locked?: boolean;
};

export const CURRENT_SELLER_ID = "SLR-LUX-001";

export const sellerProductSeed: SellerProduct[] = [
  { id:"PRD-LUX-1001", sellerId:CURRENT_SELLER_ID, name:"Rolex Submariner Date 126610LN Full Set", description:"Đồng hồ Rolex Submariner chính hãng, đầy đủ hộp, thẻ bảo hành và chứng thư kiểm định Nexus.", category:"Đồng hồ xa xỉ > Rolex > Submariner", price:285500000, images:[catalogProductImages[5],auctionProductImages[0]], variants:["RLX-SUB-126610LN"], status:"ACTIVE", updated:"Hôm nay · 09:42", locked:true },
  { id:"PRD-LUX-1002", sellerId:CURRENT_SELLER_ID, name:"Leica Q2 Monochrom Full-frame", description:"Máy ảnh Leica Q2 Monochrom cảm biến full-frame, ống kính Summilux 28mm f/1.7 ASPH.", category:"Máy ảnh & Lens > Leica > Q Series", price:84500000, images:[auctionProductImages[1],catalogProductImages[1]], variants:["LCA-Q2M-BLK","LCA-Q2M-FULL"], status:"ACTIVE", updated:"Hôm qua · 16:20" },
  { id:"PRD-LUX-1003", sellerId:CURRENT_SELLER_ID, name:"Hermès Birkin 25 Togo Noir GHW", description:"Túi Hermès Birkin 25 da Togo màu Noir, khóa vàng, tình trạng mới và đủ phụ kiện.", category:"Túi xách & Đồ da > Hermès > Birkin", price:590000000, images:[catalogProductImages[6]], variants:["HMS-B25-NOIR"], status:"DRAFT", updated:"12/10/2026 · 14:05" },
  { id:"PRD-LUX-1004", sellerId:CURRENT_SELLER_ID, name:"Patek Philippe Aquanaut 5167A Steel", description:"Patek Philippe Aquanaut thép không gỉ, mặt số đen, dây cao su nguyên bản.", category:"Đồng hồ xa xỉ > Patek Philippe > Aquanaut", price:1120000000, images:["https://images.unsplash.com/photo-1626624386327-5204714bae9f?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=80&w=900"], variants:["PP-5167A-001"], status:"INACTIVE", updated:"10/10/2026 · 08:30" },
  { id:"PRD-LUX-1005", sellerId:CURRENT_SELLER_ID, name:"Hasselblad 907X & CFV II 50C", description:"Bộ máy ảnh medium format Hasselblad 907X kèm digital back CFV II 50C.", category:"Máy ảnh & Lens > Hasselblad > Medium Format", price:112000000, images:[catalogProductImages[7]], variants:["HAS-907X-KIT"], status:"ACTIVE", updated:"08/10/2026 · 11:15" },
  { id:"PRD-LUX-1006", sellerId:CURRENT_SELLER_ID, name:"Omega Speedmaster Moonwatch Professional", description:"Đồng hồ Omega Speedmaster Moonwatch Professional chứng nhận Master Chronometer.", category:"Đồng hồ xa xỉ > Omega > Speedmaster", price:132000000, images:[auctionProductImages[3]], variants:["OMG-SPM-3861"], status:"DRAFT", updated:"05/10/2026 · 19:22" },
  { id:"PRD-LUX-1007", sellerId:CURRENT_SELLER_ID, name:"Nike Air Jordan 1 High OG Dior", description:"Giày Nike Air Jordan 1 High OG Dior phiên bản giới hạn, đầy đủ phụ kiện.", category:"Sneaker & Hiếm > Nike > Air Jordan", price:185000000, images:[catalogProductImages[8]], variants:["AJ1-DIOR-42","AJ1-DIOR-43"], status:"INACTIVE", updated:"01/10/2026 · 10:10" },
  { id:"PRD-OTHER-9001", sellerId:"SLR-OTHER-002", name:"Sản phẩm của Seller khác", description:"Không được hiển thị.", category:"Công nghệ Pro", price:1000000, images:[], variants:["OTHER-001"], status:"ACTIVE", updated:"—" },
];

export const sellerCategories = [
  "Đồng hồ xa xỉ > Rolex > Submariner",
  "Đồng hồ xa xỉ > Patek Philippe > Aquanaut",
  "Đồng hồ xa xỉ > Omega > Speedmaster",
  "Máy ảnh & Lens > Leica > Q Series",
  "Máy ảnh & Lens > Hasselblad > Medium Format",
  "Túi xách & Đồ da > Hermès > Birkin",
  "Sneaker & Hiếm > Nike > Air Jordan",
];

export function sellerProductTone(status: SellerProductStatus): "success" | "warning" | "neutral" {
  return status === "ACTIVE" ? "success" : status === "DRAFT" ? "warning" : "neutral";
}

export function sellerProductStatusLabel(status: SellerProductStatus) {
  return status === "ACTIVE" ? "Đang hoạt động" : status === "DRAFT" ? "Bản nháp" : "Không hoạt động";
}

export type InventoryMovement = {
  time: string;
  type: "Nhập kho" | "Giữ chỗ" | "Giải phóng hàng giữ chỗ" | "Xuất kho" | "Điều chỉnh tồn kho";
  change: number;
  reference: string;
  note: string;
};

export type SellerInventory = {
  sku: string;
  product: string;
  productId: string;
  warehouse: "WH_001";
  available: number;
  reserved: number;
  unavailable: number;
  image: string;
  updated: string;
  movements: InventoryMovement[];
};

export const inventoryMovementSeed: InventoryMovement[] = [
  {time:"15/10/2026 · 09:42",type:"Giữ chỗ",change:-1,reference:"RSV-AUC-9821",note:"Giữ chỗ cho phiên đấu giá, tự động hết hạn sau 30 phút."},
  {time:"15/10/2026 · 09:18",type:"Giải phóng hàng giữ chỗ",change:1,reference:"RSV-ORD-4490",note:"Đơn hàng không thanh toán trong thời hạn giữ chỗ."},
  {time:"14/10/2026 · 16:30",type:"Xuất kho",change:-1,reference:"ORD-2026-982",note:"Xuất kho để bàn giao đơn vị vận chuyển."},
  {time:"12/10/2026 · 10:05",type:"Nhập kho",change:3,reference:"RCV-WH001-882",note:"Tiếp nhận và kiểm đếm tại kho mặc định."},
  {time:"10/10/2026 · 14:12",type:"Điều chỉnh tồn kho",change:-1,reference:"ADJ-AUDIT-194",note:"Kiểm kê phát hiện sản phẩm không khả dụng."},
];

export const sellerInventorySeed: SellerInventory[] = [
  {sku:"RLX-SUB-126610LN",product:"Rolex Submariner Date 126610LN Full Set",productId:"PRD-LUX-1001",warehouse:"WH_001",available:1,reserved:1,unavailable:0,image:catalogProductImages[5],updated:"2 phút trước",movements:inventoryMovementSeed},
  {sku:"LCA-Q2M-BLK",product:"Leica Q2 Monochrom Full-frame",productId:"PRD-LUX-1002",warehouse:"WH_001",available:4,reserved:1,unavailable:0,image:auctionProductImages[1],updated:"8 phút trước",movements:[{time:"15/10/2026 · 08:40",type:"Giữ chỗ",change:-1,reference:"RSV-AUC-88921",note:"Giữ chỗ cho lượt đấu giá hợp lệ."},{time:"13/10/2026 · 15:20",type:"Nhập kho",change:5,reference:"RCV-WH001-879",note:"Nhập kho từ Seller Luxury Saigon."}]},
  {sku:"LCA-Q2M-FULL",product:"Leica Q2 Monochrom Full-frame · Full kit",productId:"PRD-LUX-1002",warehouse:"WH_001",available:0,reserved:1,unavailable:0,image:catalogProductImages[1],updated:"12 phút trước",movements:[{time:"15/10/2026 · 08:32",type:"Giữ chỗ",change:-1,reference:"RSV-ORD-2026-981",note:"Giữ chỗ cho đơn hàng đã thanh toán."},{time:"11/10/2026 · 10:00",type:"Nhập kho",change:1,reference:"RCV-WH001-861",note:"Nhập kho bộ Full kit."}]},
  {sku:"HMS-B25-NOIR",product:"Hermès Birkin 25 Togo Noir GHW",productId:"PRD-LUX-1003",warehouse:"WH_001",available:2,reserved:0,unavailable:1,image:catalogProductImages[6],updated:"35 phút trước",movements:[{time:"15/10/2026 · 07:10",type:"Điều chỉnh tồn kho",change:-1,reference:"ADJ-AUDIT-201",note:"Chuyển một sản phẩm sang trạng thái chờ tái kiểm định."},{time:"09/10/2026 · 13:45",type:"Nhập kho",change:3,reference:"RCV-WH001-842",note:"Nhập kho có chứng thư kiểm định."}]},
  {sku:"PP-5167A-001",product:"Patek Philippe Aquanaut 5167A Steel",productId:"PRD-LUX-1004",warehouse:"WH_001",available:0,reserved:0,unavailable:1,image:"https://images.unsplash.com/photo-1626624386327-5204714bae9f?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=80&w=900",updated:"1 giờ trước",movements:[{time:"15/10/2026 · 06:55",type:"Điều chỉnh tồn kho",change:-1,reference:"ADJ-AUDIT-198",note:"Khóa tồn kho trong thời gian xác minh chứng từ."},{time:"05/10/2026 · 11:30",type:"Nhập kho",change:1,reference:"RCV-WH001-808",note:"Tiếp nhận sản phẩm tại kho."}]},
  {sku:"HAS-907X-KIT",product:"Hasselblad 907X & CFV II 50C",productId:"PRD-LUX-1005",warehouse:"WH_001",available:7,reserved:0,unavailable:0,image:catalogProductImages[7],updated:"2 giờ trước",movements:[{time:"14/10/2026 · 13:12",type:"Xuất kho",change:-1,reference:"ORD-2026-955",note:"Xuất kho cho đơn hàng đã xác nhận."},{time:"01/10/2026 · 09:00",type:"Nhập kho",change:8,reference:"RCV-WH001-771",note:"Nhập kho lô hàng mới."}]},
  {sku:"AJ1-DIOR-42",product:"Nike Air Jordan 1 High OG Dior · Size 42",productId:"PRD-LUX-1007",warehouse:"WH_001",available:1,reserved:0,unavailable:0,image:catalogProductImages[8],updated:"Hôm qua",movements:[{time:"14/10/2026 · 10:10",type:"Giải phóng hàng giữ chỗ",change:1,reference:"RSV-AUC-7708",note:"Phiên đấu giá kết thúc không có người thắng."}]},
];

export function inventoryState(item: SellerInventory) {
  if (item.unavailable > 0 && item.available === 0) return "Không khả dụng";
  if (item.available === 0 && item.reserved > 0) return "Đã giữ chỗ";
  if (item.available <= 2) return "Sắp hết";
  return "Ổn định";
}

export type SellerOrderPayment = "Thanh toán thành công" | "Thanh toán thất bại" | "Đang chờ thanh toán";

export type SellerOrderState = "Chờ đóng gói" | "Đang xử lý" | "Chờ bàn giao vận chuyển" | "Đang vận chuyển" | "Hoàn thành" | "Đã hủy" | "Yêu cầu hoàn tiền";

export type SellerOrder = {
  id: string;
  sellerId: string;
  created: string;
  source: "Mua ngay" | "Đấu giá";
  auctionValid?: boolean;
  products: {sku:string;name:string;quantity:number;unitPrice:number;image:string}[];
  subtotal: number;
  shippingFee: number;
  platformFee: number;
  total: number;
  payment: SellerOrderPayment;
  state: SellerOrderState;
  shipping?: {carrier:string;tracking:string;status:string;updated:string};
  history: {time:string;state:string;note:string}[];
};

export const sellerOrderSeed: SellerOrder[] = [
  {id:"#ORD-4491",sellerId:CURRENT_SELLER_ID,created:"15/10/2026 · 09:18",source:"Mua ngay",products:[{sku:"LCA-Q2M-BLK",name:"Leica Q2 Monochrom Full-frame",quantity:1,unitPrice:84500000,image:auctionProductImages[1]}],subtotal:84500000,shippingFee:38000,platformFee:3802500,total:88340500,payment:"Thanh toán thành công",state:"Chờ đóng gói",history:[{time:"15/10/2026 · 09:18",state:"Chờ đóng gói",note:"Thanh toán đã được hệ thống xác nhận."},{time:"15/10/2026 · 09:15",state:"Đơn hàng đã tạo",note:"Đơn mua ngay được tạo thành công."}]},
  {id:"#ORD-4489",sellerId:CURRENT_SELLER_ID,created:"15/10/2026 · 08:54",source:"Đấu giá",auctionValid:true,products:[{sku:"RLX-SUB-126610LN",name:"Rolex Submariner Date 126610LN Full Set",quantity:1,unitPrice:285500000,image:catalogProductImages[5]}],subtotal:285500000,shippingFee:120000,platformFee:12847500,total:298467500,payment:"Thanh toán thành công",state:"Đang xử lý",history:[{time:"15/10/2026 · 08:54",state:"Đang xử lý",note:"Kết quả đấu giá hợp lệ và đã hoàn tất quyết toán."},{time:"15/10/2026 · 08:50",state:"Đơn hàng đã tạo",note:"Tạo từ kết quả phiên #AUC-9821 hợp lệ."}]},
  {id:"#ORD-4482",sellerId:CURRENT_SELLER_ID,created:"15/10/2026 · 08:21",source:"Mua ngay",products:[{sku:"HMS-B25-NOIR",name:"Hermès Birkin 25 Togo Noir GHW",quantity:1,unitPrice:590000000,image:catalogProductImages[6]}],subtotal:590000000,shippingFee:850000,platformFee:26550000,total:617400000,payment:"Thanh toán thành công",state:"Chờ bàn giao vận chuyển",shipping:{carrier:"GHN",tracking:"GHN88210445",status:"Chờ lấy hàng",updated:"15/10/2026 · 08:40"},history:[{time:"15/10/2026 · 08:40",state:"Chờ bàn giao vận chuyển",note:"Đã tạo vận đơn bảo hiểm hàng giá trị cao."},{time:"15/10/2026 · 08:21",state:"Đang xử lý",note:"Thanh toán thành công, tồn kho đã giữ chỗ."}]},
  {id:"#ORD-4478",sellerId:CURRENT_SELLER_ID,created:"14/10/2026 · 17:32",source:"Mua ngay",products:[{sku:"HAS-907X-KIT",name:"Hasselblad 907X & CFV II 50C",quantity:1,unitPrice:112000000,image:catalogProductImages[7]}],subtotal:112000000,shippingFee:185000,platformFee:5040000,total:117225000,payment:"Thanh toán thành công",state:"Yêu cầu hoàn tiền",shipping:{carrier:"GHN",tracking:"GHN8941092",status:"Đang trung chuyển",updated:"15/10/2026 · 07:45"},history:[{time:"15/10/2026 · 07:45",state:"Yêu cầu hoàn tiền",note:"Yêu cầu đang được Support Staff xem xét; Seller chỉ có quyền xem."},{time:"14/10/2026 · 19:10",state:"Đang vận chuyển",note:"Kiện hàng đã rời kho WH_001."}]},
  {id:"#ORD-4465",sellerId:CURRENT_SELLER_ID,created:"13/10/2026 · 14:10",source:"Đấu giá",auctionValid:true,products:[{sku:"OMG-SPM-3861",name:"Omega Speedmaster Moonwatch Professional",quantity:1,unitPrice:132000000,image:auctionProductImages[3]}],subtotal:132000000,shippingFee:120000,platformFee:5940000,total:138060000,payment:"Thanh toán thành công",state:"Đang vận chuyển",shipping:{carrier:"GHTK",tracking:"GHTK9982341",status:"Đang giao hàng",updated:"15/10/2026 · 09:14"},history:[{time:"15/10/2026 · 09:14",state:"Đang vận chuyển",note:"Kiện hàng đang trên tuyến giao phát."},{time:"14/10/2026 · 08:30",state:"Chờ bàn giao vận chuyển",note:"Vận đơn đã được tạo."}]},
  {id:"#ORD-4452",sellerId:CURRENT_SELLER_ID,created:"11/10/2026 · 10:42",source:"Mua ngay",products:[{sku:"AJ1-DIOR-42",name:"Nike Air Jordan 1 High OG Dior · Size 42",quantity:1,unitPrice:185000000,image:catalogProductImages[8]}],subtotal:185000000,shippingFee:95000,platformFee:8325000,total:193420000,payment:"Thanh toán thất bại",state:"Đã hủy",history:[{time:"11/10/2026 · 11:15",state:"Đã hủy",note:"Hệ thống hủy đơn sau khi cổng thanh toán trả về trạng thái thất bại."},{time:"11/10/2026 · 10:42",state:"Đang chờ thanh toán",note:"Đơn mua ngay được khởi tạo."}]},
  {id:"#ORD-4438",sellerId:CURRENT_SELLER_ID,created:"01/09/2026 · 16:28",source:"Mua ngay",products:[{sku:"LCA-Q2M-FULL",name:"Leica Q2 Monochrom Full-frame · Full kit",quantity:1,unitPrice:92500000,image:catalogProductImages[1]}],subtotal:92500000,shippingFee:38000,platformFee:4162500,total:96700500,payment:"Đang chờ thanh toán",state:"Đang xử lý",history:[{time:"01/09/2026 · 16:28",state:"Đang xử lý",note:"Đang chờ trạng thái chính thức từ Payment Service."}]},
  {id:"#ORD-OTHER-01",sellerId:"SLR-OTHER-002",created:"15/10/2026",source:"Mua ngay",products:[],subtotal:0,shippingFee:0,platformFee:0,total:0,payment:"Thanh toán thành công",state:"Hoàn thành",history:[]},
];

export function sellerPaymentTone(payment: SellerOrderPayment): "success"|"danger"|"warning" {
  return payment==="Thanh toán thành công"?"success":payment==="Thanh toán thất bại"?"danger":"warning";
}

export function sellerOrderTone(state: SellerOrderState): "success"|"danger"|"warning"|"info"|"neutral" {
  if(state==="Hoàn thành")return "success";
  if(state==="Đã hủy"||state==="Yêu cầu hoàn tiền")return "danger";
  if(state==="Chờ đóng gói"||state==="Chờ bàn giao vận chuyển")return "warning";
  return state==="Đang vận chuyển"?"info":"neutral";
}

export type SellerShipmentStatus = "Chờ lấy hàng"|"Đã lấy hàng"|"Đang trung chuyển"|"Đang giao hàng"|"Giao thành công"|"Giao thất bại"|"Hoàn hàng";

export type SellerShipment = {
  tracking:string;
  orderId:string;
  sellerId:string;
  carrier:"GHN"|"GHTK";
  service:string;
  fee:number;
  status:SellerShipmentStatus;
  updated:string;
  error?:string;
  history:{time:string;status:SellerShipmentStatus;note:string;eventId:string}[];
};

export const sellerShipmentSeed: SellerShipment[] = [
  {tracking:"GHN88210445",orderId:"#ORD-4482",sellerId:CURRENT_SELLER_ID,carrier:"GHN",service:"GHN Express",fee:850000,status:"Chờ lấy hàng",updated:"15/10/2026 · 08:40",history:[{time:"15/10/2026 · 08:40",status:"Chờ lấy hàng",note:"Đã tạo vận đơn sau khi Payment Service xác nhận thanh toán thành công.",eventId:"evt-ghn-88210445-01"}]},
  {tracking:"GHN8941092",orderId:"#ORD-4478",sellerId:CURRENT_SELLER_ID,carrier:"GHN",service:"GHN Tiêu chuẩn",fee:185000,status:"Đang trung chuyển",updated:"15/10/2026 · 07:45",error:"Đối tác báo chậm luân chuyển tại trung tâm phân loại. Circuit breaker vẫn đóng.",history:[{time:"15/10/2026 · 07:45",status:"Đang trung chuyển",note:"Kiện hàng rời trung tâm phân loại; trạng thái đã được chuẩn hóa.",eventId:"evt-ghn-8941092-04"},{time:"14/10/2026 · 19:10",status:"Đã lấy hàng",note:"Nhân viên vận chuyển đã tiếp nhận kiện hàng.",eventId:"evt-ghn-8941092-03"},{time:"14/10/2026 · 18:20",status:"Chờ lấy hàng",note:"Vận đơn được tạo thành công.",eventId:"evt-ghn-8941092-01"}]},
  {tracking:"GHTK9982341",orderId:"#ORD-4465",sellerId:CURRENT_SELLER_ID,carrier:"GHTK",service:"GHTK Express",fee:120000,status:"Đang giao hàng",updated:"15/10/2026 · 09:14",history:[{time:"15/10/2026 · 09:14",status:"Đang giao hàng",note:"Kiện hàng đã được bàn giao cho nhân viên giao phát.",eventId:"evt-ghtk-9982341-05"},{time:"15/10/2026 · 06:30",status:"Đang trung chuyển",note:"Kiện hàng đến bưu cục phát.",eventId:"evt-ghtk-9982341-04"},{time:"14/10/2026 · 08:30",status:"Đã lấy hàng",note:"Đối tác xác nhận lấy hàng thành công.",eventId:"evt-ghtk-9982341-02"}]},
  {tracking:"GHN7701822",orderId:"#ORD-4412",sellerId:CURRENT_SELLER_ID,carrier:"GHN",service:"GHN Tiêu chuẩn",fee:95000,status:"Giao thành công",updated:"12/10/2026 · 16:20",history:[{time:"12/10/2026 · 16:20",status:"Giao thành công",note:"Người nhận đã nhận kiện hàng.",eventId:"evt-ghn-7701822-08"}]},
  {tracking:"GHTK6618492",orderId:"#ORD-4398",sellerId:CURRENT_SELLER_ID,carrier:"GHTK",service:"GHTK Tiết kiệm",fee:78000,status:"Giao thất bại",updated:"10/10/2026 · 18:02",error:"Không liên hệ được người nhận. Hệ thống đang chờ cập nhật lần giao tiếp theo.",history:[{time:"10/10/2026 · 18:02",status:"Giao thất bại",note:"Không liên hệ được người nhận.",eventId:"evt-ghtk-6618492-07"},{time:"10/10/2026 · 09:15",status:"Đang giao hàng",note:"Bắt đầu giao hàng.",eventId:"evt-ghtk-6618492-05"}]},
  {tracking:"GHN-OTHER-001",orderId:"#ORD-OTHER-01",sellerId:"SLR-OTHER-002",carrier:"GHN",service:"GHN Express",fee:38000,status:"Đang giao hàng",updated:"15/10/2026",history:[]},
];

export function shipmentTone(status:SellerShipmentStatus):"success"|"danger"|"warning"|"info"|"neutral" {
  if(status==="Giao thành công")return "success";
  if(status==="Giao thất bại"||status==="Hoàn hàng")return "danger";
  if(status==="Chờ lấy hàng")return "warning";
  if(status==="Đang trung chuyển"||status==="Đang giao hàng")return "info";
  return "neutral";
}

export type SellerReceivedReview = {
  id:string;
  transaction:string;
  reviewer:string;
  rating:number;
  comment:string;
  submittedAt:string;
  period:"7 ngày"|"30 ngày"|"Cũ hơn";
};

export type SellerBuyerReviewTransaction = {
  id:string;
  buyer:string;
  buyerId:string;
  type:"Đơn hàng"|"Đấu giá";
  state:string;
  eligible:boolean;
  reviewed:boolean;
  rating?:number;
  comment?:string;
  submittedAt?:string;
};

export const sellerReceivedReviewSeed: SellerReceivedReview[] = [
  {id:"REV-8201",transaction:"#ORD-4412",reviewer:"Nguyễn M. A.",rating:5,comment:"Sản phẩm đúng mô tả, đóng gói rất cẩn thận và giao đúng thời gian.",submittedAt:"14/10/2026 · 20:18",period:"7 ngày"},
  {id:"REV-8188",transaction:"#AUC-7701-END",reviewer:"Trần T. M.",rating:5,comment:"Phiên đấu giá minh bạch, sản phẩm có đầy đủ chứng thư kiểm định.",submittedAt:"12/10/2026 · 09:42",period:"7 ngày"},
  {id:"REV-8094",transaction:"#ORD-4375",reviewer:"Lê H. N.",rating:4,comment:"Seller hỗ trợ nhanh, kiện hàng được bảo quản tốt.",submittedAt:"28/09/2026 · 15:30",period:"30 ngày"},
  {id:"REV-7921",transaction:"#ORD-4218",reviewer:"Buyer ẩn danh",rating:5,comment:"Giao dịch thuận lợi và thông tin sản phẩm chính xác.",submittedAt:"15/08/2026 · 11:05",period:"Cũ hơn"},
];

export const sellerBuyerReviewSeed: SellerBuyerReviewTransaction[] = [
  {id:"#ORD-4412",buyer:"Nguyễn Minh Anh",buyerId:"BUY-10248",type:"Đơn hàng",state:"Hoàn thành",eligible:true,reviewed:false},
  {id:"#AUC-7701-END",buyer:"Trần Thị Mai",buyerId:"BUY-88214",type:"Đấu giá",state:"Kết thúc thành công",eligible:true,reviewed:true,rating:5,comment:"Thanh toán đúng hạn và phối hợp nhận hàng tốt.",submittedAt:"14/10/2026 · 21:10"},
  {id:"#ORD-4491",buyer:"Buyer #9031",buyerId:"BUY-09031",type:"Đơn hàng",state:"Chờ đóng gói",eligible:false,reviewed:false},
  {id:"#AUC-9821",buyer:"Buyer dẫn đầu #318",buyerId:"BUY-00318",type:"Đấu giá",state:"Đang diễn ra",eligible:false,reviewed:false},
  {id:"#ORD-4452",buyer:"Buyer #7718",buyerId:"BUY-07718",type:"Đơn hàng",state:"Đã hủy",eligible:false,reviewed:false},
];

export type SellerAuction = {
  id:string;
  product:string;
  sku:string;
  image:string;
  startPrice:number;
  bidStep:number;
  reservePrice:number;
  condition:string;
  accessories:string;
  inspectionRequired:boolean;
  currentPrice:number;
  bids:number;
  participants:number;
  status:"Bản nháp"|"Sắp diễn ra"|"Đang diễn ra"|"Đã kết thúc"|"Đã hủy";
  starts:string;
  ends:string;
};

export const sellerAuctionSeed: SellerAuction[] = [
  {id:"#AUC-9821",product:"Rolex Submariner Date 126610LN Full Set",sku:"RLX-SUB-126610LN",image:catalogProductImages[5],startPrice:150000000,bidStep:5000000,reservePrice:250000000,condition:"Mới, đầy đủ hộp và thẻ",accessories:"Hộp, thẻ bảo hành, chứng thư Nexus",inspectionRequired:true,currentPrice:285500000,bids:42,participants:27,status:"Đang diễn ra",starts:"15/10/2026 · 08:00",ends:"15/10/2026 · 18:00"},
  {id:"#AUC-88921",product:"Leica Q2 Monochrom Full-frame",sku:"LCA-Q2M-BLK",image:auctionProductImages[1],startPrice:55000000,bidStep:1000000,reservePrice:80000000,condition:"Đã qua sử dụng, tình trạng 98%",accessories:"Hộp, pin, sạc, dây đeo",inspectionRequired:true,currentPrice:84500000,bids:28,participants:19,status:"Đang diễn ra",starts:"15/10/2026 · 09:00",ends:"15/10/2026 · 16:30"},
  {id:"#AUC-9812",product:"Patek Philippe Aquanaut 5167A Steel",sku:"PP-5167A-001",image:"https://images.unsplash.com/photo-1626624386327-5204714bae9f?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=80&w=900",startPrice:950000000,bidStep:10000000,reservePrice:1050000000,condition:"Đã qua sử dụng, nguyên bản",accessories:"Hộp và giấy chứng nhận",inspectionRequired:true,currentPrice:950000000,bids:0,participants:14,status:"Sắp diễn ra",starts:"16/10/2026 · 20:00",ends:"17/10/2026 · 20:00"},
  {id:"#AUC-DRAFT-18",product:"Hermès Birkin 25 Togo Noir GHW",sku:"HMS-B25-NOIR",image:catalogProductImages[6],startPrice:420000000,bidStep:5000000,reservePrice:550000000,condition:"Mới",accessories:"Hộp, túi vải, hóa đơn",inspectionRequired:true,currentPrice:420000000,bids:0,participants:0,status:"Bản nháp",starts:"Chưa thiết lập",ends:"Chưa thiết lập"},
  {id:"#AUC-7701-END",product:"Omega Speedmaster Moonwatch Professional",sku:"OMG-SPM-3861",image:auctionProductImages[3],startPrice:85000000,bidStep:2000000,reservePrice:120000000,condition:"Đã qua sử dụng",accessories:"Full set",inspectionRequired:true,currentPrice:132000000,bids:91,participants:48,status:"Đã kết thúc",starts:"14/10/2026 · 08:00",ends:"14/10/2026 · 18:00"},
];

export type SellerNotificationGroup = "Sản phẩm" | "Đơn hàng và thanh toán" | "Đấu giá" | "Tồn kho" | "Vận chuyển" | "Uy tín và đánh giá" | "Tài khoản";

export type SellerNotification = {
  id: string;
  sellerId: string;
  title: string;
  summary: string;
  content: string;
  group: SellerNotificationGroup;
  event: string;
  time: string;
  read: boolean;
  icon: IconName;
  related?: { label: string; page: string; target?: string };
  delivery: string;
};

export const CURRENT_NOTIFICATION_SELLER = "SLR-LUX-001";

export const sellerNotificationSeed: SellerNotification[] = [
  {id:"SNT-1009",sellerId:CURRENT_NOTIFICATION_SELLER,title:"Đơn hàng mới cần xác nhận",summary:"Đơn #ORD-4491 đã thanh toán và đang chờ cửa hàng xác nhận đóng gói.",content:"Người mua đã hoàn tất thanh toán qua Escrow. Vui lòng kiểm tra tồn kho, xác nhận đơn hàng và chuẩn bị đóng gói đúng thời hạn xử lý.",group:"Đơn hàng và thanh toán",event:"ORDER.PAID",time:"5 phút trước",read:false,icon:"bag",related:{label:"Mở đơn hàng #ORD-4491",page:"Đơn hàng",target:"#ORD-4491"},delivery:"Push: Đã xác nhận · Email: Đang xử lý"},
  {id:"SNT-1008",sellerId:CURRENT_NOTIFICATION_SELLER,title:"Phiên đấu giá sắp kết thúc",summary:"Phiên Leica Q2 Monochrom còn 14 phút và đang có 36 lượt trả giá.",content:"Phiên đấu giá đang diễn ra bình thường và sắp bước vào giai đoạn kết thúc. Hệ thống chống bắn tỉa vẫn đang hoạt động theo chính sách sàn.",group:"Đấu giá",event:"AUCTION.ENDING_SOON",time:"18 phút trước",read:false,icon:"gavel",related:{label:"Mở phiên đấu giá",page:"Đấu giá"},delivery:"Push: Đã xác nhận · Email: Đã xác nhận"},
  {id:"SNT-1007",sellerId:CURRENT_NOTIFICATION_SELLER,title:"SKU sắp hết hàng",summary:"SKU LCA-Q2M-BLK chỉ còn 2 sản phẩm khả dụng trong kho.",content:"Tồn kho khả dụng đã chạm ngưỡng cảnh báo. Hãy kiểm tra số lượng thực tế trước khi cập nhật tồn kho để tránh phát sinh đơn vượt tồn.",group:"Tồn kho",event:"INVENTORY.LOW_STOCK",time:"1 giờ trước",read:false,icon:"warehouse",related:{label:"Kiểm tra kho & SKU",page:"Kho & SKU"},delivery:"Push: Đã xác nhận · Email: Không yêu cầu"},
  {id:"SNT-1006",sellerId:CURRENT_NOTIFICATION_SELLER,title:"Vận đơn đã được tiếp nhận",summary:"GHN đã tiếp nhận vận đơn GHN-9831092-VN từ Nexus Hub.",content:"Đơn vị vận chuyển đã quét nhận kiện hàng. Trạng thái tiếp theo sẽ được cập nhật dựa trên webhook của đối tác vận chuyển.",group:"Vận chuyển",event:"SHIPMENT.PICKED_UP",time:"Hôm nay, 09:42",read:true,icon:"truck",related:{label:"Theo dõi vận đơn",page:"Fulfillment & Shipping",target:"GHN-9831092-VN"},delivery:"Push: Đã xác nhận · Email: Đã xác nhận"},
  {id:"SNT-1005",sellerId:CURRENT_NOTIFICATION_SELLER,title:"Sản phẩm đã được duyệt",summary:"Leica Q2 Monochrom đã vượt qua bước kiểm duyệt nội dung.",content:"Sản phẩm đã được phê duyệt và có thể hiển thị trên Marketplace. Thông tin giá, hình ảnh và mô tả hiện đã được công khai theo cấu hình sản phẩm.",group:"Sản phẩm",event:"PRODUCT.APPROVED",time:"Hôm qua, 16:20",read:true,icon:"box",related:{label:"Mở danh sách sản phẩm",page:"Sản phẩm"},delivery:"Push: Đã xác nhận · Email: Đã xác nhận"},
  {id:"SNT-1004",sellerId:CURRENT_NOTIFICATION_SELLER,title:"Bạn nhận được đánh giá mới",summary:"Người mua đã đánh giá 5 sao cho đơn hàng hoàn thành.",content:"Đánh giá mới đã được ghi nhận vào hồ sơ uy tín. Điểm uy tín sẽ được hệ thống tính lại theo chu kỳ và dữ liệu giao dịch đủ điều kiện.",group:"Uy tín và đánh giá",event:"REPUTATION.REVIEW_RECEIVED",time:"Hôm qua, 14:05",read:true,icon:"star",related:{label:"Xem uy tín và đánh giá",page:"Uy tín"},delivery:"Push: Đã xác nhận · Email: Không yêu cầu"},
  {id:"SNT-1003",sellerId:CURRENT_NOTIFICATION_SELLER,title:"Thanh toán Escrow đã được ghi nhận",summary:"Khoản thanh toán của đơn #ORD-4489 đang chờ đối soát hệ thống.",content:"NEXUS đã ghi nhận sự kiện thanh toán từ cổng thanh toán. Trạng thái giải ngân chỉ được cập nhật sau khi hoàn tất đối soát; thông báo này không xác nhận tiền đã được giải ngân.",group:"Đơn hàng và thanh toán",event:"PAYMENT.RECORDED",time:"12/10/2026, 11:10",read:true,icon:"refund",related:{label:"Kiểm tra đơn #ORD-4489",page:"Đơn hàng",target:"#ORD-4489"},delivery:"Push: Đã xác nhận · Email: Đang xử lý"},
  {id:"SNT-1002",sellerId:CURRENT_NOTIFICATION_SELLER,title:"Cảnh báo đăng nhập tài khoản",summary:"Tài khoản Seller được đăng nhập từ một thiết bị mới tại TP. Hồ Chí Minh.",content:"Nếu đây không phải hoạt động của bạn, hãy đổi mật khẩu và liên hệ bộ phận hỗ trợ. NEXUS không yêu cầu cung cấp mật khẩu hoặc mã OTP qua thông báo.",group:"Tài khoản",event:"ACCOUNT.NEW_LOGIN",time:"11/10/2026, 08:30",read:true,icon:"shield",delivery:"Push: Đã xác nhận · Email: Đã xác nhận"},
  {id:"SNT-1001",sellerId:CURRENT_NOTIFICATION_SELLER,title:"Sản phẩm cần bổ sung thông tin",summary:"Bản nháp Hermès Birkin 25 thiếu ảnh chứng nhận nguồn gốc.",content:"Hồ sơ sản phẩm chưa đủ điều kiện gửi kiểm duyệt. Vui lòng bổ sung ảnh chứng nhận nguồn gốc và kiểm tra lại trường mô tả tình trạng.",group:"Sản phẩm",event:"PRODUCT.REVISION_REQUIRED",time:"10/10/2026, 15:18",read:true,icon:"alert",related:{label:"Chỉnh sửa sản phẩm",page:"Sản phẩm"},delivery:"Push: Đã xác nhận · Email: Đã xác nhận"},
];
