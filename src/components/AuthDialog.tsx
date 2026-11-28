"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface Props {
  open: boolean;
  onClose: () => void;
  onAuthed: () => void;
}

type Tab = "signin" | "signup";

export function AuthDialog({ open, onClose, onAuthed }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<Tab>("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
    setNotice(null);
    const supabase = createClient();
    try {
      if (tab === "signup") {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName } },
        });
        if (err) throw err;
        if (data.session) {
          onAuthed();
          onClose();
        } else {
          // Email confirmation may be required (production config).
          setNotice("สมัครสมาชิกสำเร็จ กรุณาตรวจสอบอีเมลเพื่อยืนยันบัญชี");
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (err) throw err;
        onAuthed();
        onClose();
      }
    } catch {
      // Deliberately vague — do not reveal which field was wrong.
      setError(
        tab === "signup"
          ? "ไม่สามารถสมัครสมาชิกได้ กรุณาตรวจสอบข้อมูลแล้วลองใหม่"
          : "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="form"
      aria-label={tab === "signin" ? "เข้าสู่ระบบ" : "สมัครสมาชิก"}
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
        ปิด
      </button>
      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "signin"}
          className={tab === "signin" ? "on" : ""}
          onClick={() => {
            setTab("signin");
            setError(null);
            setNotice(null);
          }}
        >
          เข้าสู่ระบบ
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "signup"}
          className={tab === "signup" ? "on" : ""}
          onClick={() => {
            setTab("signup");
            setError(null);
            setNotice(null);
          }}
        >
          สมัครสมาชิก
        </button>
      </div>
      <form className="grid" onSubmit={submit}>
        {tab === "signup" && (
          <label className="w">
            ชื่อที่แสดง
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
              maxLength={80}
              autoComplete="nickname"
            />
          </label>
        )}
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
            minLength={tab === "signup" ? 10 : 1}
            autoComplete={tab === "signup" ? "new-password" : "current-password"}
          />
        </label>
        {tab === "signup" && (
          <p className="note w">รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร</p>
        )}
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
        {notice && <p className="note w">{notice}</p>}
        <div className="fa">
          <button type="button" className="btn" onClick={onClose}>
            ยกเลิก
          </button>
          <button className="btn on" disabled={busy}>
            {busy ? "กำลังดำเนินการ…" : tab === "signin" ? "เข้าสู่ระบบ" : "สมัครสมาชิก"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
