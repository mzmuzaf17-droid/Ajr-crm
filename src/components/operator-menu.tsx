'use client';
import { ChevronsUpDown, KeyRound, LogOut, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PasswordForm } from '@/app/(auth)/parol/password-form';
import { LogoutForm } from '@/features/auth/logout-form';
import { initials } from '@/lib/format';
import { ROLE_LABEL, type Role } from '@/lib/labels';
import { Overlay } from './overlay';
import { ThemeRow } from './theme-switch';
import { Avatar, cx } from './ui';

export interface Person {
  id: string;
  role: Role;
  full_name: string;
  room: string | null;
  sipExt: string | null;
  /** address of my photo */
  photo: string | null;
}

const ROW = 'flex h-[42px] w-full items-center gap-3 rounded-xl px-3 font-medium whitespace-nowrap hover:bg-muted';
const LINE = 'mx-1 my-[7px] h-px bg-line';

/** Who is at the computer, and everything about them: profile, password, sign out. */
export function OperatorSettings({
  me,
  inMenu = false,
  onPassword,
  onClose,
}: {
  me: Person;
  /** in the pop-up of the panel these are menu items; on a phone, plain links and buttons */
  inMenu?: boolean;
  onPassword: () => void;
  onClose: () => void;
}) {
  const item = inMenu ? { role: 'menuitem', tabIndex: -1 } : {};
  return (
    <>
      <div className="px-3 pt-1.5 pb-0.5 leading-[19px]">
        <div className="truncate font-semibold">{me.full_name}</div>
        <div className="truncate text-[13px] text-subtle">
          {ROLE_LABEL[me.role]}
          {me.room && `, ${me.room}`}
        </div>
        {me.sipExt && <div className="text-[13px] text-subtle">Ichki raqam {me.sipExt}</div>}
      </div>
      <div className={LINE} />
      <Link href="/profil" onClick={onClose} className={ROW} {...item}>
        <UserRound className="size-[18px] text-subtle" aria-hidden /> Mening profilim
      </Link>
      <button type="button" onClick={onPassword} className={ROW} {...item}>
        <KeyRound className="size-[18px] text-subtle" aria-hidden /> Parolni almashtirish
      </button>
      {/* The look is switched in the top row (U41); a phone and the logistics have no room or no row for it. */}
      {(!inMenu || me.role === 'logistics') && <ThemeRow inMenu={inMenu} className={ROW} />}
      <div className={LINE} />
      <LogoutForm>
        <button type="submit" className={cx(ROW, 'text-danger')} {...item}>
          <LogOut className="size-[18px]" aria-hidden /> Chiqish
        </button>
      </LogoutForm>
    </>
  );
}

export function PasswordDialog({
  onClose,
  returnFocus,
}: {
  onClose: () => void;
  returnFocus?: React.RefObject<HTMLElement | null>;
}) {
  return createPortal(
    <Overlay title="Parolni almashtirish" onClose={onClose} returnFocus={returnFocus}>
      <PasswordForm inProfile />
    </Overlay>,
    document.body,
  );
}

/** The bottom of the side panel: my name; pressed, it opens my settings. Arrows move, Esc closes. */
export function OperatorMenu({ me, folded }: { me: Person; folded: boolean }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = () =>
    Array.from(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]') ?? []);

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  return (
    <div
      ref={box}
      className="relative flex-none"
      onBlur={(e) => {
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          button.current?.focus();
          return;
        }
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        const all = items();
        const next =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? all.length - 1
              : step
                ? (all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length
                : -1;
        if (next < 0) return;
        e.preventDefault();
        all[next]?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${me.full_name}, ${ROLE_LABEL[me.role]}: sozlamalar`}
        title={folded ? me.full_name : undefined}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          'flex h-[54px] w-full items-center gap-2.5 rounded-[14px] text-left leading-[18px] whitespace-nowrap',
          folded ? 'justify-center' : 'px-2',
          open ? 'bg-n-on shadow-n-on' : 'hover:bg-n-on hover:shadow-n-on',
        )}
      >
        {me.photo ? (
          <Avatar name={me.full_name} src={me.photo} size={36} />
        ) : (
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-n-face text-[13px] font-semibold text-primary"
          >
            {initials(me.full_name)}
          </span>
        )}
        {!folded && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{me.full_name}</span>
              <span className="block text-[12.5px] text-subtle">{ROLE_LABEL[me.role]}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-subtle" aria-hidden />
          </>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Operator sozlamalari"
          className={cx(
            'absolute z-10 max-h-[calc(100dvh-6rem)] w-[264px] overflow-y-auto rounded-[18px] bg-n-pop p-2 text-fg shadow-n-pop',
            folded ? 'bottom-0 left-[62px]' : 'bottom-[62px] left-0',
          )}
        >
          <OperatorSettings
            me={me}
            inMenu
            onClose={() => setOpen(false)}
            onPassword={() => {
              setOpen(false);
              setPassword(true);
            }}
          />
        </div>
      )}
      {password && <PasswordDialog onClose={() => setPassword(false)} returnFocus={button} />}
    </div>
  );
}
