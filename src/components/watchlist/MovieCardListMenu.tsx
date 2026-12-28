import React, { useEffect, useRef } from 'react';
import { Check, FolderPlus, X } from 'lucide-react';
import type { CustomList } from '../../models';
import { ListIcon } from '../common';

export interface MovieCardListMenuProps {
  isOpen: boolean;
  customLists: CustomList[];
  itemCustomListIds: string[];
  onToggleList: (listId: string) => void;
  onClose: () => void;
  onOpenManageLists?: () => void;
}

export const MovieCardListMenu: React.FC<MovieCardListMenuProps> = ({
  isOpen,
  customLists,
  itemCustomListIds,
  onToggleList,
  onClose,
  onOpenManageLists,
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const supportsPopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  useEffect(() => {
    const el = popoverRef.current;
    if (!el || !supportsPopover || typeof el.showPopover !== 'function') return;

    if (isOpen) {
      if (!el.matches(':popover-open')) {
        el.showPopover();
      }
    } else if (el.matches(':popover-open')) {
      el.hidePopover();
    }
  }, [isOpen, supportsPopover]);

  useEffect(() => {
    const el = popoverRef.current;
    if (!el || !supportsPopover) return;

    const handleToggle = (e: Event) => {
      const toggleEvent = e as ToggleEvent;
      if (toggleEvent.newState === 'closed' && isOpen) {
        onClose();
      }
    };

    el.addEventListener('toggle', handleToggle);
    return () => el.removeEventListener('toggle', handleToggle);
  }, [isOpen, onClose, supportsPopover]);

  // Fallback for browsers/test environments without native Popover API
  useEffect(() => {
    if (!isOpen || supportsPopover) return;
    const handleOutsideClick = () => onClose();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('click', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, supportsPopover]);

  if (!supportsPopover && !isOpen) return null;

  return (
    <div
      ref={popoverRef}
      {...(supportsPopover ? { popover: 'auto' } : {})}
      onClick={(e) => e.stopPropagation()}
      className={
        supportsPopover
          ? 'm-auto w-72 max-w-[calc(100vw-2rem)] bg-[#141726]/95 border border-purple-500/30 rounded-xl p-3 shadow-2xl backdrop-blur-xl text-inherit backdrop:bg-black/40'
          : 'absolute top-11 left-2 right-2 z-40 bg-[#141726]/95 border border-purple-500/30 rounded-xl p-2.5 shadow-2xl backdrop-blur-xl animate-in fade-in duration-150'
      }
      aria-label="Organize in custom lists"
    >
      <div className="text-[11px] font-semibold text-gray-300 px-1 py-1 border-b border-white/10 mb-2 flex items-center justify-between">
        <span className="truncate font-medium">Add to list</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close list menu"
          className="text-gray-400 hover:text-white p-0.5 rounded hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X size={12} />
        </button>
      </div>

      {customLists.length === 0 ? (
        <div className="p-2 text-center text-xs text-gray-400 space-y-2">
          <p>No custom lists yet.</p>
          {onOpenManageLists && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenManageLists();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/35 text-purple-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <FolderPlus size={12} />
              <span>Create a list</span>
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="max-h-44 overflow-y-auto space-y-1 custom-scrollbar">
            {customLists.map((list) => {
              const inList = itemCustomListIds.includes(list.id);
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => onToggleList(list.id)}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs transition-colors text-left cursor-pointer ${
                    inList
                      ? 'bg-purple-500/25 text-purple-200 font-semibold'
                      : 'text-gray-300 hover:bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <ListIcon icon={list.emoji} className="w-3.5 h-3.5 text-purple-300" />
                    <span className="truncate">{list.name}</span>
                  </span>
                  {inList && <Check size={13} className="text-purple-400 shrink-0 ml-1" />}
                </button>
              );
            })}
          </div>
          {onOpenManageLists && (
            <div className="mt-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenManageLists();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium text-purple-300 hover:text-purple-200 hover:bg-purple-500/10 transition-colors cursor-pointer"
              >
                <FolderPlus size={12} />
                <span>Manage / Create lists</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
