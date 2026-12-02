import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { type Role, type IconName } from "../types/presentation";

export const nav: Record<Role, { group: string; items: [string, IconName][] }[]> = {
  Administrator: [
    { group: "TỔNG QUAN", items: [["Tổng quan", "grid"]] },
    { group: "NGƯỜI DÙNG", items: [["Quản lý người dùng", "users"], ["Vai trò & Quyền", "shield"]] },
    { group: "DANH MỤC & SẢN PHẨM", items: [["Sản phẩm", "box"], ["Danh mục", "tag"]] },
    { group: "THƯƠNG MẠI & ĐẤU GIÁ", items: [["Đơn hàng", "bag"], ["Đấu giá", "gavel"], ["Vận chuyển", "truck"]] },
    { group: "TÌM KIẾM & HỖ TRỢ", items: [["Quản lý uy tín", "star"], ["Thông báo", "bell"]] },
    { group: "GIÁM SÁT", items: [["Audit Logs", "shield"], ["Event Logs", "list"]] },
    { group: "HỆ THỐNG", items: [["Cấu hình hệ thống", "settings"], ["Cài đặt cá nhân", "user"]] },
  ],
  Buyer: [
    { group: "KHÁM PHÁ", items: [["Trang chủ", "home"], ["Sản phẩm", "box"], ["Danh mục", "tag"], ["Đấu giá", "gavel"]] },
    { group: "MUA SẮM", items: [["Giỏ hàng", "cart"], ["Đơn hàng của tôi", "bag"], ["Theo dõi vận chuyển", "truck"]] },
    { group: "TÀI KHOẢN", items: [["Thông báo", "bell"], ["Uy tín & Đánh giá", "star"], ["Hồ sơ & Bảo mật", "users"]] },
  ],
  Seller: [
    { group: "TỔNG QUAN", items: [["Bảng điều khiển", "grid"]] },
    { group: "VẬN HÀNH", items: [["Sản phẩm", "box"], ["Kho & SKU", "warehouse"], ["Đơn hàng", "bag"], ["Đấu giá", "gavel"], ["Fulfillment & Shipping", "truck"]] },
    { group: "TÀI KHOẢN", items: [["Uy tín", "star"], ["Thông báo", "bell"], ["Hồ sơ & Bảo mật", "users"]] },
  ],
  Support: [
    { group: "TỔNG QUAN", items: [["Support Dashboard", "grid"]] },
    { group: "XỬ LÝ YÊU CẦU", items: [["Yêu cầu", "message"], ["Khiếu nại", "alert"], ["Tranh chấp", "shield"]] },
    { group: "TRA CỨU", items: [["Người dùng", "users"], ["Đơn hàng", "bag"], ["Đấu giá", "gavel"], ["Vận chuyển", "truck"], ["Uy tín", "star"]] },
    { group: "GIÁM SÁT", items: [["Event Logs", "list"], ["Trạng thái hệ thống", "activity"]] },
    { group: "TÀI KHOẢN", items: [["Thông báo", "bell"], ["Hồ sơ & Bảo mật", "user"]] },
  ],
};
