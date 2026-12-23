// One thing to do in Puna e sotme, as the cells of a ListRow: what it is, whose it is, and by when. A date that
// has come is red. Relative imports, so vitest can load this file.
import { ListCell, ListRow } from "../ui/ListTable";
import type { ReactNode } from "react";

export function TaskRow({ title, text, client, when, urgent, action }: {
  title: string; text?: ReactNode; client?: string; when: string; urgent?: boolean; action: ReactNode;
}) {
  return (
    <ListRow>
      <ListCell kind="title">
        {title}
        {text && <span className="block text-[13px] font-normal text-ink-2">{text}</span>}
      </ListCell>
      {client && <ListCell>{client}</ListCell>}
      <ListCell className={urgent ? "font-medium text-bad!" : "text-ink-3!"}>{when}</ListCell>
      <ListCell kind="actions">{action}</ListCell>
    </ListRow>
  );
}
