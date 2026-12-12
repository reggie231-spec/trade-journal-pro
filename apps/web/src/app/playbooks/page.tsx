"use client";

import { Suspense, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { AdherenceReport } from "@/components/adherence-report";
import { FilterBar } from "@/components/filter-bar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { postJson, useApi } from "@/lib/use-api";
import { STRATEGY_TEMPLATES } from "@/lib/strategy-templates";

interface Playbook {
  id: string;
  name: string;
  description: string;
  rules: string[];
  tradeCount: number;
}

export default function PlaybooksPage() {
  return (
    <Suspense>
      <Playbooks />
    </Suspense>
  );
}

function Playbooks() {
  const { data, refresh } = useApi<{ playbooks: Playbook[] }>("/api/playbooks");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [rules, setRules] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const begin = (playbook?: Playbook) => {
    setEditingId(playbook?.id ?? null);
    setName(playbook?.name ?? "");
    setDescription(playbook?.description ?? "");
    setRules(playbook?.rules.join("\n") ?? "");
    setError("");
    setOpen(true);
  };

  const save = async () => {
    setError("");
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        rules: [...new Set(rules.split("\n").map((rule) => rule.trim()).filter(Boolean))],
      };
      await postJson(
        editingId ? `/api/playbooks/${editingId}` : "/api/playbooks",
        payload,
        editingId ? "PATCH" : "POST",
      );
      setOpen(false);
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save playbook.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <FilterBar
        title="Playbooks"
        actions={
          <Button size="sm" onClick={() => begin()}>
            <Plus />
            New playbook
          </Button>
        }
      />
      <div className="space-y-2 px-4 pt-4">
        <p className="text-sm font-medium">Optional strategy templates</p>
        <p className="text-xs text-muted-foreground">
          Start blank or load a checklist, edit it, then save only if you want to use it.
          CRT / DOL is entirely optional.
        </p>
        <div className="flex flex-wrap gap-2">
          {STRATEGY_TEMPLATES.map((template) => (
            <Button
              key={template.name}
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingId(null);
                setError("");
                setName(template.name);
                setDescription(template.description);
                setRules(template.rules.join("\n"));
                setOpen(true);
              }}
            >
              {template.name}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.playbooks.length === 0 && (
          <p className="col-span-full py-16 text-center text-sm text-muted-foreground">
            A playbook is a setup you trade on purpose — name it, write its rules, then tag trades
            with it and let Reports tell you if it actually pays.
          </p>
        )}
        {data?.playbooks.map((playbook) => (
          <Card key={playbook.id}>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-foreground text-base font-semibold">
                {playbook.name}
              </CardTitle>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <span className="text-xs text-muted-foreground">{playbook.tradeCount} trades</span>
                <Button variant="outline" size="sm" onClick={() => begin(playbook)}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                  onClick={async () => {
                    if (
                      confirm(
                        `Delete "${playbook.name}"? Trades keep their data, just lose the link.`,
                      )
                    ) {
                      await postJson(`/api/playbooks/${playbook.id}`, undefined, "DELETE");
                      refresh();
                    }
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {playbook.description && (
                <p className="text-sm text-muted-foreground">{playbook.description}</p>
              )}
              {playbook.rules.length > 0 && (
                <ul className="space-y-1 text-sm">
                  {playbook.rules.map((rule, index) => (
                    <li key={index} className="flex min-w-0 gap-2 break-words">
                      <span className="text-muted-foreground">{index + 1}.</span>
                      {rule}
                    </li>
                  ))}
                </ul>
              )}
              <AdherenceReport bookId={playbook.id} />
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit playbook" : "New playbook"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Name (e.g. Opening range breakout)"
            />
            <Input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="One-line description"
            />
            <Textarea
              value={rules}
              onChange={(event) => setRules(event.target.value)}
              placeholder={
                "One rule per line:\nOnly A+ setups\nRisk max 1R\nNo entries after 11:30"
              }
              className="min-h-32"
            />
            {editingId && (
              <p className="text-xs text-muted-foreground">
                Rule assessments use exact rule text. Renaming or removing a rule can change
                historical adherence reports; create a separate playbook for a materially new
                strategy version.
              </p>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button onClick={save} disabled={!name.trim() || saving}>
              {saving ? "Saving…" : editingId ? "Save changes" : "Create"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
