import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { type Role } from "../types/presentation";

export type MockAccount = { id: string; name: string; email: string; password: string; role: Role; demo?: boolean };

export type MockSession = { id: string; name: string; email: string; role: Role; expiresAt: number };

export type AuthView = "login" | "register" | "forgot" | "reset" | "expired";
