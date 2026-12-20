"use client";

import { useMemo } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowLeft, Eye, EyeOff, GripVertical, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  addSection,
  changeVariant,
  moveSection,
  removeSection,
  setVisible,
  updateSection,
  type OpResult,
} from "@/lib/builder/ops";
import { SECTION_META, type FieldDef } from "@/lib/builder/registry";
import { SECTION_TYPES, type Section } from "@/lib/builder/schema";
import { cn } from "@/lib/utils";
import { useBuilderStore } from "../store";
import { BlockEditor } from "./block-editor";

function useApply() {
  const apply = useBuilderStore((s) => s.apply);
  return (result: OpResult, key?: string) => {
    if (result.ok) apply(result.page, { key });
    else toast.error(result.error);
  };
}

function Row({ section }: { section: Section }) {
  const run = useApply();
  const page = useBuilderStore((s) => s.page);
  const selected = useBuilderStore((s) => s.selectedId === section.id);
  const select = useBuilderStore((s) => s.select);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: section.id });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex items-center gap-1 rounded-lg border bg-card px-1 py-1",
        selected && "border-primary ring-1 ring-primary",
        isDragging && "z-10 opacity-90 shadow-lg",
        !section.visible && "opacity-60"
      )}
    >
      <button
        type="button"
        aria-label={`Drag ${SECTION_META[section.type].label}`}
        className="cursor-grab touch-none p-1.5 text-muted-foreground active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => select(section.id)}
        className="min-w-0 flex-1 px-1 py-1.5 text-left"
      >
        <span className="block truncate text-sm font-medium">
          {SECTION_META[section.type].label}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {SECTION_META[section.type].variants[section.variant] ?? section.variant}
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={section.visible ? "Hide section" : "Show section"}
        onClick={() => run(setVisible(page, section.id, !section.visible))}
      >
        {section.visible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
      </Button>
    </div>
  );
}

function FieldInput({
  field,
  section,
}: {
  field: FieldDef;
  section: Section;
}) {
  const run = useApply();
  const page = useBuilderStore((s) => s.page);
  const props = section.props as Record<string, unknown>;
  const value = props[field.key];
  const key = `${section.id}.${field.key}`;
  const set = (v: unknown) => run(updateSection(page, section.id, { [field.key]: v }), key);

  if (field.kind === "boolean") {
    return (
      <div className="flex items-center justify-between py-1">
        <Label htmlFor={key}>{field.label}</Label>
        <Switch
          id={key}
          checked={value !== false && (value === true || field.key !== "groupByCategory")}
          onCheckedChange={(v) => set(v)}
        />
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      <Label htmlFor={key}>{field.label}</Label>
      {field.kind === "textarea" ? (
        <Textarea
          id={key}
          value={typeof value === "string" ? value : ""}
          maxLength={field.max}
          rows={field.key === "html" || field.key === "css" ? 8 : 3}
          className={field.key === "html" || field.key === "css" ? "font-mono text-xs" : undefined}
          placeholder={field.placeholder}
          onChange={(e) => set(e.target.value === "" ? null : e.target.value)}
        />
      ) : (
        <Input
          id={key}
          type={field.kind === "number" ? "number" : "text"}
          value={typeof value === "number" || typeof value === "string" ? String(value) : ""}
          min={field.min}
          max={field.max}
          placeholder={field.placeholder}
          maxLength={field.kind === "text" ? field.max : undefined}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") return set(null);
            if (field.kind === "number") {
              const n = Number(raw);
              if (!Number.isFinite(n)) return;
              return set(Math.trunc(n));
            }
            set(raw);
          }}
        />
      )}
      {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
    </div>
  );
}

function SectionEditor({ section }: { section: Section }) {
  const run = useApply();
  const page = useBuilderStore((s) => s.page);
  const select = useBuilderStore((s) => s.select);
  const meta = SECTION_META[section.type];
  const variants = Object.entries(meta.variants);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => select(null)}>
          <ArrowLeft className="mr-1 size-4" /> Sections
        </Button>
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          onClick={() => {
            run(removeSection(page, section.id));
            toast("Section removed", { description: "Press Ctrl/⌘+Z to undo." });
          }}
        >
          <Trash2 className="mr-1 size-4" /> Remove
        </Button>
      </div>
      <div>
        <h3 className="font-semibold">{meta.label}</h3>
        <p className="text-xs text-muted-foreground">{meta.description}</p>
      </div>

      {variants.length > 1 && (
        <div className="space-y-1.5">
          <Label>Layout</Label>
          <div className="grid grid-cols-2 gap-2">
            {variants.map(([id, label]) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={section.variant === id ? "default" : "outline"}
                className="h-auto whitespace-normal py-2 text-xs"
                onClick={() => run(changeVariant(page, section.id, id))}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {section.type === "layout" ? (
        <BlockEditor section={section} />
      ) : (
        meta.fields.map((f) => <FieldInput key={f.key} field={f} section={section} />)
      )}
    </div>
  );
}

export function SectionsPanel() {
  const run = useApply();
  const page = useBuilderStore((s) => s.page);
  const selectedId = useBuilderStore((s) => s.selectedId);
  const select = useBuilderStore((s) => s.select);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const ids = useMemo(() => page.sections.map((s) => s.id), [page.sections]);
  const selected = page.sections.find((s) => s.id === selectedId);

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const to = ids.indexOf(String(e.over.id));
    if (to >= 0) run(moveSection(page, String(e.active.id), to));
  };

  if (selected) return <SectionEditor key={selected.id} section={selected} />;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Sections</h3>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline">
              <Plus className="mr-1 size-4" /> Add
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {SECTION_TYPES.map((type) => {
              const meta = SECTION_META[type];
              const exists = !meta.repeatable && page.sections.some((s) => s.type === type);
              return (
                <DropdownMenuItem
                  key={type}
                  disabled={exists}
                  className="flex-col items-start gap-0.5"
                  onSelect={() => {
                    const result = addSection(page, { type });
                    run(result);
                    if (result.ok) {
                      const added = result.page.sections.find(
                        (s) => !page.sections.some((o) => o.id === s.id)
                      );
                      if (added) select(added.id);
                    }
                  }}
                >
                  <span className="text-sm font-medium">{meta.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {exists ? "Already on the page" : meta.description}
                  </span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {page.sections.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          The page is empty. Add a section, or ask the AI to build one.
        </p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <div className="space-y-1.5">
              {page.sections.map((s) => (
                <Row key={s.id} section={s} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
      <p className="text-xs text-muted-foreground">
        Content (bio, projects, skills…) comes from your profile.{" "}
        <a className="underline" href="/settings/profile" target="_blank" rel="noreferrer">
          Edit profile
        </a>
      </p>
    </div>
  );
}
