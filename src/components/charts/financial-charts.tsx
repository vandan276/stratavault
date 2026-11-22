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
            stroke={isDark ? "rgba(184,242,44,0.09)" : "rgba(13,43,20,0.08)"}
          />
          <XAxis dataKey="day" stroke={isDark ? "#7f9471" : "#5d7260"} fontSize={11} />
          <YAxis stroke={isDark ? "#7f9471" : "#5d7260"} fontSize={11} />
          <Tooltip
            contentStyle={{
              backgroundColor: isDark ? "#0f180a" : "#FFFFFF",
              border: isDark ? "1px solid rgba(184,242,44,0.2)" : "1px solid #d9e4cc",
              borderRadius: "12px",
              color: isDark ? "#f2f8ea" : "#0a2310",
              fontSize: "12px",
              boxShadow: "0 12px 28px -10px rgba(8,14,5,0.35)",
            }}
          />
          <Bar
            dataKey="deposits"
            name="Deposits (USDT)"
            fill={isDark ? "#b8f22c" : "#15803d"}
            radius={[6, 6, 0, 0]}
          />
          <Bar
            dataKey="withdrawals"
            name="Withdrawals (USDT)"
            fill={isDark ? "#3f7d20" : "#65a30d"}
            radius={[6, 6, 0, 0]}
          />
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

  const primaryStroke = isDark ? "#b8f22c" : "#166534";
  const secondaryStroke = isDark ? "#34d399" : "#65a30d";

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="svInvGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={primaryStroke} stopOpacity={0.28} />
              <stop offset="95%" stopColor={primaryStroke} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="svDistGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={secondaryStroke} stopOpacity={0.28} />
              <stop offset="95%" stopColor={secondaryStroke} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={isDark ? "rgba(184,242,44,0.09)" : "rgba(13,43,20,0.08)"}
          />
          <XAxis dataKey="day" stroke={isDark ? "#7f9471" : "#5d7260"} fontSize={11} />
          <YAxis stroke={isDark ? "#7f9471" : "#5d7260"} fontSize={11} />
          <Tooltip
            contentStyle={{
              backgroundColor: isDark ? "#0f180a" : "#FFFFFF",
              border: isDark ? "1px solid rgba(184,242,44,0.2)" : "1px solid #d9e4cc",
              borderRadius: "12px",
              color: isDark ? "#f2f8ea" : "#0a2310",
              fontSize: "12px",
              boxShadow: "0 12px 28px -10px rgba(8,14,5,0.35)",
            }}
          />
          <Area
            type="monotone"
            dataKey="investmentValue"
            name="Active Principal (USDT)"
            stroke={primaryStroke}
            fill="url(#svInvGrad)"
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="distributions"
            name="Approved Distributions (USDT)"
            stroke={secondaryStroke}
            fill="url(#svDistGrad)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
