"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatUtcDate } from "@/lib/utils";

interface NotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  async function load() {
    const res = await fetch("/api/notifications");
    if (res.ok) {
      const data = await res.json();
      setItems(data.notifications);
      setUnreadCount(data.unreadCount);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/notifications").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setItems(data.notifications);
        setUnreadCount(data.unreadCount);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    await load();
  }

  async function markRead(id: string) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationId: id }),
    });
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-heading">Notifications</h1>
          <p className="text-sm text-muted">
            Security alerts, KYC updates, deposits, withdrawals, and distribution postings.
          </p>
        </div>
        {unreadCount > 0 && (
          <Button size="sm" variant="outline" onClick={markAllRead}>
            <CheckCheck className="h-4 w-4" /> Mark All Read ({unreadCount})
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-blue-600 dark:text-blue-400" /> Inbox
          </CardTitle>
          <CardDescription>{items.length} recent notifications</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.length === 0 ? (
            <p className="text-sm text-muted">No notifications yet.</p>
          ) : (
            items.map((n) => (
              <div
                key={n.id}
                className={`rounded-xl border p-4 transition-colors ${
                  n.is_read
                    ? "border-hairline bg-subtle/40"
                    : "border-blue-600/25 bg-blue-50/70 dark:border-blue-500/30 dark:bg-blue-500/5"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="uppercase">
                        {n.category}
                      </Badge>
                      <span className="text-sm font-semibold text-heading">{n.title}</span>
                    </div>
                    <p className="text-xs leading-relaxed text-body">{n.message}</p>
                    <p className="text-[11px] text-muted">{formatUtcDate(n.created_at)}</p>
                  </div>
                  {!n.is_read && (
                    <Button size="sm" variant="ghost" onClick={() => markRead(n.id)}>
                      Mark Read
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
