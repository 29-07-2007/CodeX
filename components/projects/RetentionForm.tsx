import { updateRetention } from "@/lib/actions";
import { RETENTION_OPTIONS } from "@/lib/retention";
import { fmtDay } from "@/lib/format";
import type { ProjectRow } from "@/types/db";

export default function RetentionForm({ project, back }: { project: ProjectRow; back?: "settings" }) {
  return (
    <form action={updateRetention} className="space-y-3">
      <input type="hidden" name="project_id" value={project.id} />
      {back && <input type="hidden" name="back" value={back} />}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <label className="label" htmlFor={`ret-${project.id}`}>Retention</label>
          <select id={`ret-${project.id}`} name="retention" defaultValue={project.retention_policy} className="input">
            {RETENTION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <button className="btn btn-primary">Save</button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="delete_source" defaultChecked={project.delete_source_after_scan} />
        Delete source ZIP after analysis (findings are kept; rescanning then requires a new upload)
      </label>
      <p className="text-xs text-muted">
        {project.delete_at ? `Automatic deletion: ${fmtDay(project.delete_at)}.` : "Automatic deletion: none."} Changing the policy restarts the countdown from now.
      </p>
    </form>
  );
}
