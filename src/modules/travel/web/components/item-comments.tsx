"use client";

import { Fragment } from "react";
import { ActionButton } from "@/core/ui/action-button";
import { Dialog, useDialog, useDialogForm } from "@/core/ui/dialog";
import { FormFeedback } from "@/core/ui/form-message";
import { Icon } from "@/core/ui/icon";
import type { TripItem } from "../../service/trips";
import { addCommentAction, deleteCommentAction } from "../actions";
import type { BoardContext } from "./trip-board";

export function CommentsButton({ item, context }: { item: TripItem; context: BoardContext }) {
  const { comments, tripId, userId, managerId } = context;
  const dialog = useDialog();
  const mine = comments.filter((comment) => comment.itemId === item.id);

  return (
    <>
      <button {...dialog.triggerProps} aria-label={mine.length > 0 ? `「${item.title}」的留言，${mine.length} 則` : `「${item.title}」的留言`} title="留言" className="trv-tool">
        <Icon name="message-circle" className="size-4" />
        {mine.length > 0 && <span className="tabular-nums">{mine.length}</span>}
      </button>
      <Dialog {...dialog.dialogProps} title={`「${item.title}」的留言`} size="sm">
        <div className="stack">
          {mine.length > 0 && (
            <ul className="stack">
              {mine.map((comment) => (
                <li key={comment.id} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink">{comment.authorName}</p>
                    <p className="break-words text-ink">{comment.body}</p>
                  </div>
                  {(comment.userId === userId || managerId === userId) && (
                    <ActionButton action={deleteCommentAction} fields={{ tripId, commentId: comment.id }} aria-label="刪除這則留言" className="btn-ghost btn-sm btn-icon">
                      <Icon name="x" className="size-4" />
                    </ActionButton>
                  )}
                </li>
              ))}
            </ul>
          )}
          <CommentForm tripId={tripId} itemId={item.id} onDone={dialog.done} />
        </div>
      </Dialog>
    </>
  );
}

function CommentForm({ tripId, itemId, onDone }: { tripId: number; itemId: number; onDone: (message: string | undefined) => void }) {
  const { state, pending, formProps } = useDialogForm(addCommentAction, onDone);
  return (
    <form {...formProps} className="stack">
      <input type="hidden" name="tripId" value={tripId} />
      <input type="hidden" name="itemId" value={itemId} />
      <label className="field">
        <span className="field-label">留言</span>
        <textarea name="body" rows={2} required data-autofocus className="input" />
      </label>
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <button type="submit" disabled={pending} className="btn-primary self-end">
        {pending ? "送出中…" : "送出"}
      </button>
    </form>
  );
}
