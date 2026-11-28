"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface Props {
  open: boolean;
  onClose: () => void;
  onAuthed: () => void;
}

export function AuthDialog({ open, onClose, onAuthed }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    try {
      const { error: err } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (err) throw err;
      onAuthed();
      onClose();
    } catch {
      // Deliberately vague — do not reveal which field was wrong.
      setError("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="form"
      aria-label="เข้าสู่ระบบ"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <button
        type="button"
        className="btn x"
        onClick={onClose}
        aria-label="ปิด"
      >
        ×
      </button>
      <h2 style={{ paddingRight: 56 }}>เข้าสู่ระบบ</h2>
      <form className="grid" onSubmit={submit}>
        <label className="w">
          อีเมล
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </label>
        <label className="w">
          รหัสผ่าน
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
        <div className="fa">
          <button type="button" className="btn" onClick={onClose}>
            ยกเลิก
          </button>
          <button className="btn on" disabled={busy}>
            {busy ? "กำลังดำเนินการ…" : "เข้าสู่ระบบ"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
