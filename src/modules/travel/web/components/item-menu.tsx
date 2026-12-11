"use client";

import { Fragment } from "react";
import { DeleteMenuItem } from "@/core/ui/delete-menu-item";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { Icon } from "@/core/ui/icon";
import { MoreMenu } from "@/core/ui/more-menu";
import type { TripItem } from "../../service/trips";
import { deleteItemAction } from "../actions";
import { neighbourMove } from "../board-model";
import { ItemForm } from "./item-form";
import type { BoardContext } from "./trip-board";

/** 拖曳以外的操作都在這裡 鍵盤與手機跨天移動靠它 視窗放在選單外面才不會跟著收起 */
export function ItemMenu({ item, context, tripId }: { item: TripItem; context: BoardContext; tripId: number }) {
  const edit = useDialog();
  const relocate = useDialog();
  const { items, move, lists } = context;
  const step = (direction: -1 | 1) => {
    const next = neighbourMove(items, item.id, direction);
    if (next) move(next);
  };

  return (
    <>
      <MoreMenu label={`「${item.title}」的選項`}>
        <button {...edit.triggerProps} className="menu-item">
          <Icon name="pencil" className="size-4" />
          修改
        </button>
        <button type="button" onClick={() => step(-1)} className="menu-item">
          <Icon name="arrow-up" className="size-4" />
          上移
        </button>
        <button type="button" onClick={() => step(1)} className="menu-item">
          <Icon name="arrow-down" className="size-4" />
          下移
        </button>
        <button {...relocate.triggerProps} className="menu-item">
          <Icon name="arrow-left-right" className="size-4" />
          移到別天
        </button>
        <DeleteMenuItem action={deleteItemAction.bind(null, tripId)} fields={{ id: item.id }} confirmMessage={`確定刪除「${item.title}」？`} label="刪除" deletedMessage={`已刪除「${item.title}」`} />
      </MoreMenu>
      <Dialog {...edit.dialogProps} title={`修改「${item.title}」`} size="sm">
        <ItemForm tripId={tripId} item={item} onDone={edit.done} onCancel={edit.close} />
      </Dialog>
      <Dialog {...relocate.dialogProps} title={`把「${item.title}」移到…`} size="sm">
        <ul className="stack">
          {lists.map(({ day, label }) => (
            <li key={day ?? "pool"}>
              <button
                type="button"
                disabled={day === item.day}
                onClick={() => {
                  move({ itemId: item.id, toDay: day, beforeId: null });
                  relocate.close();
                }}
                className="btn-secondary w-full"
              >
                {label}
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
