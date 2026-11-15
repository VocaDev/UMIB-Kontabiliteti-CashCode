"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import { Button } from "./Button";
import { UPLOAD_TYPES, checkUploadFile, formatFileSize, type UploadProblem } from "./uploadCheck";

/** All text comes in as props, so the component works with the translation files. */
export type PhotoUploadLabels = {
  title: string;
  /** e.g. "JPEG, PNG, WebP ose PDF, deri në 10 MB" */
  hint: string;
  takePhoto: string;
  chooseFile: string;
  dropHere: string;
  remove: string;
  errors: Record<UploadProblem, string>;
};

type PhotoUploadProps = {
  labels: PhotoUploadLabels;
  /** Called with a file that passed the checks, or null when it is removed. */
  onFile: (file: File | null) => void;
  disabled?: boolean;
};

const ACCEPT = UPLOAD_TYPES.join(",");

export function PhotoUpload({ labels, onFile, disabled = false }: PhotoUploadProps) {
  const uid = useId();
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<UploadProblem | null>(null);
  const [dragging, setDragging] = useState(false);

  function take(next: File | undefined) {
    if (!next) return;
    const found = checkUploadFile(next);
    setProblem(found);
    setFile(found ? null : next);
    onFile(found ? null : next);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (!disabled) take(e.dataTransfer.files[0]);
  }

  function clear() {
    setFile(null);
    setProblem(null);
    onFile(null);
    if (camera.current) camera.current.value = "";
    if (picker.current) picker.current.value = "";
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        aria-describedby={`${uid}-hint`}
        className={`flex flex-col items-center gap-3 rounded-(--r) border border-dashed px-4 py-6 text-center ${
          dragging ? "border-ink-2 bg-sel" : problem ? "border-bad" : "border-input bg-head"
        }`}
      >
        <p className="font-medium">{labels.title}</p>
        <p id={`${uid}-hint`} className="text-xs text-ink-3">
          {labels.hint}
        </p>

        {file ? (
          <div className="flex max-w-full flex-wrap items-center justify-center gap-2 text-sm">
            <span className="min-w-0 truncate font-medium">{file.name}</span>
            <span className="text-ink-3">{formatFileSize(file.size)}</span>
            <Button variant="ghost" onClick={clear} disabled={disabled}>
              {labels.remove}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap justify-center gap-2">
            {/* The camera button is only for touch screens, where it opens the camera directly.
                The wrapper hides it, because Button's own inline-flex would win over "hidden". */}
            <span className="hidden pointer-coarse:contents">
              <Button variant="primary" onClick={() => camera.current?.click()} disabled={disabled}>
                {labels.takePhoto}
              </Button>
            </span>
            <Button onClick={() => picker.current?.click()} disabled={disabled}>
              {labels.chooseFile}
            </Button>
          </div>
        )}
        <p className="hidden text-xs text-ink-3 pointer-fine:block">{labels.dropHere}</p>

        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => take(e.target.files?.[0])}
        />
        <input ref={picker} type="file" accept={ACCEPT} hidden onChange={(e) => take(e.target.files?.[0])} />
      </div>
      {problem && (
        <p role="alert" className="text-xs text-bad">
          {labels.errors[problem]}
        </p>
      )}
    </div>
  );
}
