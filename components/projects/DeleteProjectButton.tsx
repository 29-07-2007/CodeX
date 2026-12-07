"use client";
import { useRef } from "react";
import { deleteProject } from "@/lib/actions";

export default function DeleteProjectButton({ projectId, back = "projects", label = "Delete Project" }: { projectId: string; back?: "projects" | "settings"; label?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="btn text-high" onClick={() => ref.current?.showModal()}>{label}</button>
      <dialog ref={ref} className="m-auto w-[min(28rem,92vw)] rounded-xl border border-line bg-surface p-6 text-fg backdrop:bg-black/50">
        <form action={deleteProject} className="space-y-4">
          <input type="hidden" name="project_id" value={projectId} />
          <input type="hidden" name="back" value={back} />
          <h2 className="text-lg font-semibold">Delete this project?</h2>
          <p className="text-sm text-muted">This will permanently remove the project source files, scan records, findings and associated project data.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancel</button>
            <button className="btn btn-danger">Delete Permanently</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
