"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatUtcDate } from "@/lib/utils";

interface SettingRow {
  setting_key: string;
  category: string;
  setting_value: Record<string, unknown>;
  description: string;
  updated_at: string;
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<SettingRow[]>([]);
  const [draftJson, setDraftJson] = useState<Record<string, string>>({});
  const [adminActions, setAdminActions] = useState<
    Array<{
      id: string;
      admin_email: string;
      action_type: string;
      target_type: string;
      target_id: string;
      reason: string | null;
      created_at: string;
    }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      actor_email: string | null;
      actor_role: string;
      event_type: string;
      resource_type: string;
      severity: string;
      created_at: string;
    }>
  >([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/settings");
    if (res.ok) {
      const data = await res.json();
      setSettings(data.settings);
      setAdminActions(data.adminActions);
      setAuditLogs(data.auditLogs);
      const map: Record<string, string> = {};
      for (const s of data.settings as SettingRow[]) {
        map[s.setting_key] = JSON.stringify(s.setting_value, null, 2);
      }
      setDraftJson(map);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/settings").then(async (res) => {
      if (active && res.ok) {
        const data = await res.json();
        setSettings(data.settings);
        setAdminActions(data.adminActions);
        setAuditLogs(data.auditLogs);
        const map: Record<string, string> = {};
        for (const s of data.settings as SettingRow[]) {
          map[s.setting_key] = JSON.stringify(s.setting_value, null, 2);
        }
        setDraftJson(map);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function saveSetting(key: string) {
    setError(null);
    setNotice(null);
    try {
      const parsed = JSON.parse(draftJson[key] ?? "{}");
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settingKey: key,
          settingValue: parsed,
          reason: `Platform configuration update for ${key}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Unable to update setting.");
      else {
        setNotice(`Saved ${key} and logged administrative action.`);
        await load();
      }
    } catch {
      setError(`Invalid JSON syntax in ${key}.`);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-heading">Platform Settings &amp; Audit Trail</h1>
        <p className="text-sm text-muted">
          Configure BEP20 (BNB Smart Chain) network addresses, limits, fees, maintenance mode, and inspect immutable audit logs.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert variant="verified">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="settings">
        <TabsList>
          <TabsTrigger value="settings">Platform Settings</TabsTrigger>
          <TabsTrigger value="admin_actions">Admin Actions</TabsTrigger>
          <TabsTrigger value="audit_logs">Security Audit Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="settings" className="grid gap-4 lg:grid-cols-2">
          {settings.map((s) => (
            <Card key={s.setting_key}>
              <CardHeader>
                <CardTitle className="font-mono-tabular text-sm">{s.setting_key}</CardTitle>
                <CardDescription className="text-xs">{s.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Textarea
                  className="font-mono-tabular text-xs min-h-[140px]"
                  value={draftJson[s.setting_key] ?? ""}
                  onChange={(e) =>
                    setDraftJson((p) => ({ ...p, [s.setting_key]: e.target.value }))
                  }
                />
                <Button size="sm" onClick={() => saveSetting(s.setting_key)}>
                  <Save className="h-3.5 w-3.5" /> Save Setting
                </Button>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="admin_actions">
          <Card>
            <CardHeader>
              <CardTitle>Immutable Admin Action History</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Admin</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {adminActions.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="text-xs font-medium text-heading">{a.admin_email}</TableCell>
                      <TableCell className="text-xs capitalize">
                        {a.action_type.replace(/_/g, " ")}
                      </TableCell>
                      <TableCell className="font-mono-tabular text-xs text-muted">
                        {a.target_type}:{a.target_id.slice(0, 10)}
                      </TableCell>
                      <TableCell className="text-xs text-body">{a.reason ?? "—"}</TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(a.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit_logs">
          <Card>
            <CardHeader>
              <CardTitle>System &amp; Security Audit Trail</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Actor</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Event</TableHead>
                    <TableHead>Resource</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditLogs.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="text-xs">{l.actor_email ?? "Anonymous/System"}</TableCell>
                      <TableCell className="text-xs">{l.actor_role}</TableCell>
                      <TableCell className="font-mono-tabular text-xs text-[#166534] dark:text-[#b8f22c]">
                        {l.event_type}
                      </TableCell>
                      <TableCell className="text-xs">{l.resource_type}</TableCell>
                      <TableCell className="text-xs uppercase">{l.severity}</TableCell>
                      <TableCell className="text-xs text-muted">
                        {formatUtcDate(l.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
