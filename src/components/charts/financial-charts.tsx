"use client";

import { useSyncExternalStore } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/components/theme/theme-provider";

export interface DashboardChartPoint {
  day: string;
  deposits: number;
  withdrawals: number;
  distributions: number;
  investmentValue: number;
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function DepositWithdrawalChart({
  data,
}: {
  data: DashboardChartPoint[];
}) {
  const isClient = useIsClient();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  if (!isClient) {
    return <div className="h-64 w-full animate-pulse rounded-xl bg-subtle" />;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)"}
          />
          <XAxis dataKey="day" stroke={isDark ? "#94A3B8" : "#64748B"} fontSize={11} />
          <YAxis stroke={isDark ? "#94A3B8" : "#64748B"} fontSize={11} />
          <Tooltip
            contentStyle={{
              backgroundColor: isDark ? "#0D1528" : "#FFFFFF",
              border: isDark ? "1px solid rgba(148,163,184,0.2)" : "1px solid #E2E8F0",
              borderRadius: "10px",
              color: isDark ? "#F8FAFC" : "#0F172A",
              fontSize: "12px",
              boxShadow: "0 10px 25px -10px rgba(15,23,42,0.2)",
            }}
          />
          <Bar dataKey="deposits" name="Deposits (USDT)" fill="#10B981" radius={[5, 5, 0, 0]} />
          <Bar dataKey="withdrawals" name="Withdrawals (USDT)" fill="#3B82F6" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function InvestmentDistributionChart({
  data,
}: {
  data: DashboardChartPoint[];
}) {
  const isClient = useIsClient();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  if (!isClient) {
    return <div className="h-64 w-full animate-pulse rounded-xl bg-subtle" />;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="svInvGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#6366F1" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="svDistGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)"}
          />
          <XAxis dataKey="day" stroke={isDark ? "#94A3B8" : "#64748B"} fontSize={11} />
          <YAxis stroke={isDark ? "#94A3B8" : "#64748B"} fontSize={11} />
          <Tooltip
            contentStyle={{
              backgroundColor: isDark ? "#0D1528" : "#FFFFFF",
              border: isDark ? "1px solid rgba(148,163,184,0.2)" : "1px solid #E2E8F0",
              borderRadius: "10px",
              color: isDark ? "#F8FAFC" : "#0F172A",
              fontSize: "12px",
              boxShadow: "0 10px 25px -10px rgba(15,23,42,0.2)",
            }}
          />
          <Area
            type="monotone"
            dataKey="investmentValue"
            name="Active Principal (USDT)"
            stroke="#6366F1"
            fill="url(#svInvGrad)"
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="distributions"
            name="Approved Distributions (USDT)"
            stroke="#10B981"
            fill="url(#svDistGrad)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
