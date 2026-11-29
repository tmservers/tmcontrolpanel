"use client";

import { cn, formatBytes } from "@/lib/utils";
import { IconFile, IconUpload, IconX } from "@tabler/icons-react";
import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Button } from "./button";

interface FileDropzoneProps {
  value: File[];
  onChange: (files: File[]) => void;
  // Same syntax as the input's accept attribute, e.g. ".zip,application/zip".
  accept?: string;
  multiple?: boolean;
  maxSize?: number;
  disabled?: boolean;
  label?: ReactNode;
  hint?: ReactNode;
  onReject?: (message: string) => void;
  className?: string;
  id?: string;
  "aria-invalid"?: boolean;
}

// Dropped files skip the input's accept filter, so check them here too.
function matchesAccept(file: File, accept?: string) {
  if (!accept) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept
    .split(",")
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule.startsWith(".")) return name.endsWith(rule);
      if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
      return type === rule;
    });
}

export function FileDropzone({
  value,
  onChange,
  accept,
  multiple = false,
  maxSize,
  disabled = false,
  label,
  hint,
  onReject,
  className,
  id,
  "aria-invalid": ariaInvalid,
}: FileDropzoneProps) {
  const input = useRef<HTMLInputElement>(null);
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const incoming = multiple ? Array.from(list) : [list[0]];
    const rejected: string[] = [];
    const accepted = incoming.filter((file) => {
      if (!matchesAccept(file, accept)) {
        rejected.push(`${file.name} is not an accepted file type`);
        return false;
      }
      if (maxSize !== undefined && file.size > maxSize) {
        rejected.push(`${file.name} is larger than ${formatBytes(maxSize, 0)}`);
        return false;
      }
      return true;
    });

    const message = rejected.length ? rejected.join(". ") : null;
    setError(message);
    if (message) onReject?.(message);
    if (accepted.length)
      onChange(multiple ? [...value, ...accepted] : accepted);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!disabled) addFiles(event.dataTransfer.files);
  }

  const showDropArea = multiple || value.length === 0;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {showDropArea && (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled || undefined}
          data-invalid={ariaInvalid || !!error || undefined}
          aria-describedby={hint ? `${inputId}-hint` : undefined}
          data-dragging={dragging || undefined}
          onClick={() => !disabled && input.current?.click()}
          onKeyDown={(event) => {
            if (disabled || (event.key !== "Enter" && event.key !== " "))
              return;
            event.preventDefault();
            input.current?.click();
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input px-6 py-8 text-center transition-colors outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30",
            "data-[dragging]:border-primary data-[dragging]:bg-primary/5",
            "data-[invalid]:border-destructive aria-disabled:pointer-events-none aria-disabled:opacity-50",
          )}
        >
          <div className="flex size-8 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <IconUpload className="size-4" />
          </div>
          <p className="text-xs/relaxed">
            {label ?? (
              <>
                <span className="font-medium text-primary-text">
                  Click to browse
                </span>{" "}
                or drag {multiple ? "files" : "a file"} here
              </>
            )}
          </p>
          {hint && (
            <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
              {hint}
            </p>
          )}
        </div>
      )}

      {value.length > 0 && (
        <ul className="flex flex-col gap-2">
          {value.map((file, index) => (
            <li
              key={`${file.name}-${file.size}-${file.lastModified}`}
              className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2"
            >
              <IconFile className="size-4 shrink-0 text-muted-foreground" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-xs/relaxed font-medium">
                  {file.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatBytes(file.size)}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                aria-label={`Remove ${file.name}`}
                onClick={() => {
                  setError(null);
                  onChange(value.filter((_, i) => i !== index));
                }}
              >
                <IconX />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}

      <input
        ref={input}
        id={inputId}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        hidden
        onChange={(event) => {
          addFiles(event.target.files);
          // Allow picking the same file again after removing it.
          event.target.value = "";
        }}
      />
    </div>
  );
}
