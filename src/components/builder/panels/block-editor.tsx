"use client";

import { ArrowDown, ArrowUp, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { addBlock, duplicateBlock, moveBlock, removeBlock, updateBlock } from "@/lib/builder/block-ops";
import {
  BLOCK_LABELS,
  BLOCK_TYPES,
  blockSummary,
  COLUMN_LAYOUTS,
  isContainer,
  type Block,
  type BlockType,
} from "@/lib/builder/blocks";
import { updateSection, type OpResult } from "@/lib/builder/ops";
import type { Section } from "@/lib/builder/schema";
import { cn } from "@/lib/utils";
import { useBuilderStore } from "../store";

type LayoutSection = Extract<Section, { type: "layout" }>;

function useApply() {
  const apply = useBuilderStore((s) => s.apply);
  return (result: OpResult, key?: string) => {
    if (result.ok) apply(result.page, { key });
    else toast.error(result.error);
  };
}

// ---------------------------------------------------------------- inspector fields

type Field =
  | { key: string; label: string; kind: "text" | "area" | "lines" | "bool"; hint?: string }
  | { key: string; label: string; kind: "select"; options: readonly string[]; numeric?: boolean };

const FIELDS: Record<BlockType, Field[]> = {
  stack: [
    { key: "direction", label: "Direction", kind: "select", options: ["column", "row"] },
    { key: "justify", label: "Justify", kind: "select", options: ["start", "center", "end", "between"] },
  ],
  columns: [
    { key: "layout", label: "Columns", kind: "select", options: COLUMN_LAYOUTS },
    { key: "valign", label: "Vertical align", kind: "select", options: ["stretch", "top", "center"] },
  ],
  heading: [
    { key: "text", label: "Text", kind: "area", hint: "Placeholders: {{name}} {{title}} {{tagline}}" },
    { key: "level", label: "Level", kind: "select", options: ["1", "2", "3", "4"], numeric: true },
  ],
  text: [
    { key: "text", label: "Text", kind: "area", hint: "Placeholders: {{name}} {{bio}} {{email}} …" },
    { key: "size", label: "Size", kind: "select", options: ["sm", "md", "lg"] },
    { key: "muted", label: "Muted color", kind: "bool" },
  ],
  image: [
    { key: "src", label: "Image URL", kind: "text", hint: "https://… or {{avatar}}" },
    { key: "alt", label: "Alt text", kind: "text" },
    { key: "ratio", label: "Shape", kind: "select", options: ["auto", "square", "video", "wide"] },
    { key: "fit", label: "Fit", kind: "select", options: ["cover", "contain"] },
  ],
  button: [
    { key: "label", label: "Label", kind: "text" },
    { key: "href", label: "Link", kind: "text", hint: "#contact, https://…, mailto:…" },
    { key: "variant", label: "Look", kind: "select", options: ["solid", "outline", "ghost"] },
  ],
  divider: [],
  spacer: [{ key: "size", label: "Size", kind: "select", options: ["sm", "md", "lg", "xl"] }],
  list: [
    { key: "items", label: "Items (one per line)", kind: "lines" },
    { key: "style", label: "Marker", kind: "select", options: ["bullets", "check", "numbers"] },
  ],
  tags: [{ key: "items", label: "Tags (one per line)", kind: "lines" }],
  video: [
    { key: "url", label: "YouTube or Vimeo link", kind: "text" },
    { key: "ratio", label: "Shape", kind: "select", options: ["video", "wide"] },
  ],
};

function Choice({
  label,
  value,
  options,
  onChange,
  allowNone,
}: {
  label: string;
  value: string | undefined;
  options: readonly string[];
  onChange: (v: string | null) => void;
  allowNone?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <Button
            key={o}
            type="button"
            size="sm"
            variant={value === o ? "default" : "outline"}
            className="h-7 px-2.5 text-xs"
            aria-pressed={value === o}
            onClick={() => onChange(allowNone && value === o ? null : o)}
          >
            {o}
          </Button>
        ))}
      </div>
    </div>
  );
}

function Inspector({ block }: { block: Block }) {
  const run = useApply();
  const page = useBuilderStore((s) => s.page);
  const setProp = (key: string, v: unknown) =>
    run(updateBlock(page, block.id, { props: { [key]: v } }), `${block.id}.${key}`);
  const setStyle = (key: string, v: unknown) =>
    run(updateBlock(page, block.id, { style: { [key]: v } }), `${block.id}.s.${key}`);
  const st = block.style ?? {};

  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
      <p className="text-xs font-medium text-muted-foreground">
        {BLOCK_LABELS[block.type]} settings
      </p>
      {FIELDS[block.type].map((f) => {
        const id = `${block.id}-${f.key}`;
        const value = block.props[f.key];
        if (f.kind === "select") {
          return (
            <Choice
              key={f.key}
              label={f.label}
              value={value === undefined ? undefined : String(value)}
              options={f.options}
              onChange={(v) => setProp(f.key, v === null ? null : f.numeric ? Number(v) : v)}
            />
          );
        }
        if (f.kind === "bool") {
          return (
            <div key={f.key} className="flex items-center justify-between">
              <Label htmlFor={id}>{f.label}</Label>
              <Switch id={id} checked={value === true} onCheckedChange={(v) => setProp(f.key, v)} />
            </div>
          );
        }
        return (
          <div key={f.key} className="space-y-1.5">
            <Label htmlFor={id}>{f.label}</Label>
            {f.kind === "text" ? (
              <Input
                id={id}
                value={typeof value === "string" ? value : ""}
                onChange={(e) => setProp(f.key, e.target.value === "" ? null : e.target.value)}
              />
            ) : (
              <Textarea
                id={id}
                rows={f.kind === "lines" ? 5 : 3}
                value={
                  f.kind === "lines"
                    ? Array.isArray(value)
                      ? value.join("\n")
                      : ""
                    : typeof value === "string"
                      ? value
                      : ""
                }
                onChange={(e) =>
                  setProp(
                    f.key,
                    f.kind === "lines"
                      ? e.target.value.split("\n").slice(0, 30)
                      : e.target.value === ""
                        ? null
                        : e.target.value
                  )
                }
              />
            )}
            {"hint" in f && f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
          </div>
        );
      })}

      <div className="space-y-3 border-t pt-3">
        <p className="text-xs font-medium text-muted-foreground">Style</p>
        <Choice label="Align" value={st.align} options={["left", "center", "right"]} allowNone onChange={(v) => setStyle("align", v)} />
        <Choice label="Padding" value={st.padding} options={["none", "sm", "md", "lg", "xl"]} allowNone onChange={(v) => setStyle("padding", v)} />
        {isContainer(block.type) && (
          <Choice label="Gap" value={st.gap} options={["none", "sm", "md", "lg", "xl"]} allowNone onChange={(v) => setStyle("gap", v)} />
        )}
        <Choice label="Background" value={st.background} options={["none", "card", "primary", "accent"]} allowNone onChange={(v) => setStyle("background", v)} />
        <Choice label="Max width" value={st.maxWidth} options={["sm", "md", "lg", "full"]} allowNone onChange={(v) => setStyle("maxWidth", v)} />
        <Choice label="Hide on" value={st.hideOn} options={["mobile", "desktop"]} allowNone onChange={(v) => setStyle("hideOn", v)} />
        <div className="flex items-center justify-between">
          <Label htmlFor={`${block.id}-border`}>Border</Label>
          <Switch id={`${block.id}-border`} checked={st.border === true} onCheckedChange={(v) => setStyle("border", v ? true : null)} />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor={`${block.id}-rounded`}>Rounded corners</Label>
          <Switch id={`${block.id}-rounded`} checked={st.rounded === true} onCheckedChange={(v) => setStyle("rounded", v ? true : null)} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- tree

function AddMenu({
  parentId,
  label,
  size = "sm",
}: {
  parentId: string;
  label?: string;
  size?: "sm" | "icon";
}) {
  const run = useApply();
  const page = useBuilderStore((s) => s.page);
  const selectBlock = useBuilderStore((s) => s.selectBlock);

  const add = (type: BlockType) => {
    const r = addBlock(page, { parentId, spec: { type } });
    run(r);
    if (!r.ok) return;
    // Select the block we just created: the one whose id was not there before.
    const before = JSON.stringify(page);
    const created = collectIds(r.page).find((id) => !before.includes(`"${id}"`));
    const sectionId = r.page.sections.find((s) => s.id === parentId)?.id ?? useBuilderStore.getState().selectedId ?? undefined;
    if (created) selectBlock(created, sectionId);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size={size}
          variant="outline"
          className={size === "icon" ? "size-7" : "h-8"}
          aria-label={label ?? "Add block"}
        >
          <Plus className={size === "icon" ? "size-3.5" : "mr-1 size-4"} />
          {size === "icon" ? null : (label ?? "Add block")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {BLOCK_TYPES.map((t) => (
          <DropdownMenuItem key={t} onSelect={() => add(t)}>
            {BLOCK_LABELS[t]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function collectIds(page: { sections: Section[] }): string[] {
  const ids: string[] = [];
  const visit = (list: Block[]) =>
    list.forEach((b) => {
      ids.push(b.id);
      if (b.children) visit(b.children);
    });
  page.sections.forEach((s) => s.type === "layout" && s.props.children && visit(s.props.children));
  return ids;
}

function TreeNode({
  block,
  parentId,
  index,
  count,
  depth,
}: {
  block: Block;
  parentId: string;
  index: number;
  count: number;
  depth: number;
}) {
  const run = useApply();
  const page = useBuilderStore((s) => s.page);
  const selected = useBuilderStore((s) => s.selectedBlockId === block.id);
  const selectBlock = useBuilderStore((s) => s.selectBlock);
  const container = isContainer(block.type);

  return (
    <div>
      <div
        className={cn(
          "group flex items-center gap-0.5 rounded-md border bg-card py-0.5 pr-0.5",
          selected && "border-primary ring-1 ring-primary"
        )}
        style={{ marginLeft: depth * 12 }}
      >
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1 px-2 py-1.5 text-left"
          onClick={() => selectBlock(selected ? null : block.id)}
          aria-pressed={selected}
        >
          {container && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
          <span className="shrink-0 text-xs font-medium">{BLOCK_LABELS[block.type]}</span>
          <span className="truncate text-xs text-muted-foreground">{blockSummary(block)}</span>
        </button>
        {container && <AddMenu parentId={block.id} size="icon" label={`Add inside ${BLOCK_LABELS[block.type]}`} />}
        <Button variant="ghost" size="icon" className="size-7" aria-label="Move up" disabled={index === 0}
          onClick={() => run(moveBlock(page, block.id, { parentId, index: index - 1 }))}>
          <ArrowUp className="size-3.5" />
        </Button>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Move down" disabled={index >= count - 1}
          onClick={() => run(moveBlock(page, block.id, { parentId, index: index + 1 }))}>
          <ArrowDown className="size-3.5" />
        </Button>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Duplicate"
          onClick={() => run(duplicateBlock(page, block.id))}>
          <Copy className="size-3.5" />
        </Button>
        <Button variant="ghost" size="icon" className="size-7 text-destructive hover:text-destructive" aria-label="Delete block"
          onClick={() => {
            run(removeBlock(page, block.id));
            toast("Block removed", { description: "Press Ctrl/⌘+Z to undo." });
          }}>
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      {selected && (
        <div style={{ marginLeft: depth * 12 }} className="my-1.5">
          <Inspector block={block} />
        </div>
      )}
      {block.children?.map((c, i) => (
        <div key={c.id} className="mt-1">
          <TreeNode block={c} parentId={block.id} index={i} count={block.children!.length} depth={depth + 1} />
        </div>
      ))}
    </div>
  );
}

const WIDTHS = ["narrow", "normal", "wide", "full"] as const;
const PADS = ["none", "sm", "md", "lg"] as const;
const BGS = ["none", "card", "primary", "accent"] as const;

export function BlockEditor({ section }: { section: LayoutSection }) {
  const run = useApply();
  const page = useBuilderStore((s) => s.page);
  const children = section.props.children ?? [];
  const set = (key: string, v: string | null) =>
    run(updateSection(page, section.id, { [key]: v }), `${section.id}.${key}`);

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <Choice label="Width" value={section.props.width} options={WIDTHS} allowNone onChange={(v) => set("width", v)} />
        <Choice label="Vertical padding" value={section.props.paddingY} options={PADS} allowNone onChange={(v) => set("paddingY", v)} />
        <Choice label="Background" value={section.props.background} options={BGS} allowNone onChange={(v) => set("background", v)} />
      </div>
      <div className="flex items-center justify-between">
        <Label>Blocks</Label>
        <AddMenu parentId={section.id} />
      </div>
      {children.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
          No blocks yet. Add a heading, columns, an image… or ask the AI to design this section.
        </p>
      ) : (
        <div className="space-y-1">
          {children.map((b, i) => (
            <TreeNode key={b.id} block={b} parentId={section.id} index={i} count={children.length} depth={0} />
          ))}
        </div>
      )}
    </div>
  );
}
