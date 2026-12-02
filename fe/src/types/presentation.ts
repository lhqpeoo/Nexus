import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

export type Role = "Administrator" | "Buyer" | "Seller" | "Support";

export type IconName =
  | "grid" | "users" | "user" | "shield" | "box" | "tag" | "bag" | "gavel"
  | "warehouse" | "truck" | "star" | "bell" | "activity" | "refresh" | "refund" | "server" | "settings" | "send"
  | "ticket" | "message" | "alert" | "search" | "chevron" | "plus" | "copy"
  | "arrow" | "check" | "clock" | "more" | "external" | "logout" | "list" | "x" | "eye" | "eye-off" | "lock" | "home" | "cart";
